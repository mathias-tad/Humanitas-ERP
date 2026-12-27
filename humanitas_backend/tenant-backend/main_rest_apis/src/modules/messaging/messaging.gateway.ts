import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { isActiveParticipant } from './conversation-membership';
import { ModuleRef } from '@nestjs/core';
// Used only when a call ends (never while the classes load), so the import cycle is harmless.
import { MessagingService } from './messaging.service';
import { PushNotificationService } from '../notifications/push-notification.service';
import type { CallPushEvent } from './calls/call-push';
import { CallRegistry, RING_TIMEOUT_MS, callDuration, callSummary, callView, type Call, type CallEndReason, type CallKind } from './calls/call-registry';

@WebSocketGateway({
    cors: { origin: true, credentials: true },
    namespace: '/messaging',
})
export class MessagingGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    /** Calls in progress (voice and video in chat). */
    readonly calls = new CallRegistry();

    /** Short-lived cache of conversation participants (typing events are frequent). */
    private readonly participantCache = new Map<string, { ids: string[]; expires: number }>();

    constructor(
        private readonly jwtService: JwtService,
        private readonly configService: ConfigService,
        private readonly databaseService: DatabaseService,
        private readonly moduleRef: ModuleRef,
    ) { }

    private async getParticipantIds(tenantId: string, conversationId: string): Promise<string[]> {
        const key = `${tenantId}:${conversationId}`;
        const hit = this.participantCache.get(key);
        if (hit && hit.expires > Date.now()) return hit.ids;
        const ds = await this.databaseService.getTenantConnectionById(tenantId);
        const rows = await ds.query(
            `SELECT user_id FROM conversation_participants
             WHERE conversation_id::text = $1 AND left_at IS NULL`,
            [String(conversationId)],
        );
        const ids = rows.map((r: any) => String(r.user_id));
        this.participantCache.set(key, { ids, expires: Date.now() + 30_000 });
        if (this.participantCache.size > 5000) this.participantCache.clear();
        return ids;
    }

    async handleConnection(client: Socket) {
        try {
            const token = this.extractToken(client);
            if (!token) { client.disconnect(); return; }

            const payload = this.jwtService.verify(token, {
                secret: this.configService.get('JWT_SECRET'),
            });

            const userId = payload.sub;
            const tenantId = payload.tenantId;
            const userKey = `${tenantId}:${userId}`;

            client.join(`user:${userKey}`);
            client.join(`tenant:${tenantId}`);
            client.data.userId = userId;
            client.data.tenantId = tenantId;

            this.server.to(`tenant:${tenantId}`).emit('userStatus', { userId, isOnline: true });

            const sockets = await this.server.in(`tenant:${tenantId}`).fetchSockets();
            const onlineUserIds = Array.from(new Set(sockets.map(s => s.data.userId).filter(Boolean)));
            client.emit('initialPresence', onlineUserIds);
        } catch (err) {
            client.disconnect();
        }
    }

    async handleDisconnect(client: Socket) {
        if (client.data?.userId && client.data?.tenantId) {
            const { userId, tenantId } = client.data;
            this.server.to(`tenant:${tenantId}`).emit('userStatus', { userId, isOnline: false });
            // Their last window closed: they leave the call they were in.
            const call = this.calls.callOf(tenantId, String(userId));
            if (call) {
                const left = await this.server.in(`user:${tenantId}:${userId}`).fetchSockets().catch(() => []);
                if (!left.length) this.leaveCall(tenantId, String(userId), call.id);
            }
        }
    }

    private extractToken(client: Socket): string | undefined {
        const cookies = client.handshake.headers?.cookie;
        if (cookies) {
            const match = cookies.match(/access_token=([^;]+)/);
            if (match) return match[1];
        }
        return client.handshake.auth?.token;
    }

    // ── WS Events (client → server) ──────────────────────────────

    @SubscribeMessage('typing')
    async handleTyping(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { conversationId: string; isTyping: boolean },
    ) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.conversationId) return;
        try {
            // Only notify members of this conversation — and only if the sender is one of them.
            const participantIds = await this.getParticipantIds(tenantId, data.conversationId);
            if (!participantIds.includes(String(userId))) return;
            const payload = { conversationId: data.conversationId, userId, isTyping: !!data.isTyping };
            for (const pid of participantIds) {
                if (pid !== String(userId)) this.server.to(`user:${tenantId}:${pid}`).emit('typing', payload);
            }
        } catch {
            // ignore transient DB errors for typing indicators
        }
    }

    @SubscribeMessage('joinConversation')
    async handleJoinConversation(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { conversationId: string },
    ) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.conversationId) {
            return { ok: false, error: 'unauthorized' };
        }
        try {
            const ds = await this.databaseService.getTenantConnectionById(tenantId);
            // SECURITY: only current participants may subscribe to a conversation's room.
            if (!(await isActiveParticipant(ds, data.conversationId, userId))) {
                return { ok: false, error: 'forbidden' };
            }
            client.join(`conv:${data.conversationId}`);
            return { ok: true };
        } catch {
            return { ok: false, error: 'unavailable' };
        }
    }

    @SubscribeMessage('leaveConversation')
    handleLeaveConversation(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { conversationId: string },
    ) {
        client.leave(`conv:${data.conversationId}`);
    }

    // ── Calls (voice and video in chat) ──────────────────────────

    private emitCall(tenantId: string, userIds: string[], event: string, data: any) {
        for (const u of new Set(userIds)) this.server.to(`user:${tenantId}:${u}`).emit(event, data);
    }

    @SubscribeMessage('call:start')
    async handleCallStart(@ConnectedSocket() client: Socket, @MessageBody() data: { conversationId: string; kind: CallKind }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.conversationId) return { ok: false, error: 'unauthorized' };
        const kind: CallKind = data.kind === 'video' ? 'video' : 'audio';
        try {
            const ds = await this.databaseService.getTenantConnectionById(tenantId);
            const [conv] = await ds.query(`SELECT type FROM conversations WHERE id::text = $1`, [String(data.conversationId)]);
            if (!conv) return { ok: false, error: 'not_found' };
            if (conv.type === 'channel' || conv.type === 'broadcast') return { ok: false, error: 'not_in_channels' };
            const participants = await this.getParticipantIds(tenantId, data.conversationId);
            if (!participants.includes(String(userId))) return { ok: false, error: 'forbidden' };
            const res = this.calls.start({ tenantId, conversationId: data.conversationId, kind, userId: String(userId), participants, direct: conv.type === 'direct' });
            if ('error' in res) return { ok: false, error: res.error };
            const call = res.call;
            const view = callView(call);
            this.emitCall(tenantId, call.invited, 'call:incoming', view);
            this.emitCall(tenantId, [String(userId)], 'call:handled', { callId: call.id, by: client.id });
            // Phones with the app closed ring through push.
            const [caller] = await ds.query(`SELECT full_name FROM users WHERE id::text = $1`, [String(userId)]).catch(() => []);
            this.pushCall(tenantId, call.invited, { type: 'call', callId: call.id, conversationId: call.conversationId, kind: call.kind, callerName: caller?.full_name ?? '' });
            setTimeout(() => {
                const t = this.calls.timeout(call.id);
                if (t) this.callEnded(t.call, t.ended);
            }, RING_TIMEOUT_MS).unref?.();
            await ds.query(
                `INSERT INTO call_sessions (id, conversation_id, started_by, kind, state, participants) VALUES ($1, $2, $3, $4, 'ringing', $5::uuid[])`,
                [call.id, call.conversationId, call.startedBy, call.kind, [call.startedBy, ...call.invited]],
            ).catch(() => undefined);
            return { ok: true, call: view };
        } catch {
            return { ok: false, error: 'unavailable' };
        }
    }

    @SubscribeMessage('call:accept')
    async handleCallAccept(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.callId) return { ok: false, error: 'unauthorized' };
        const before = this.calls.get(data.callId)?.state;
        const res = this.calls.accept(data.callId, tenantId, String(userId));
        if ('error' in res) return { ok: false, error: res.error };
        const call = res.call;
        // Their other windows and phones stop ringing.
        this.emitCall(tenantId, [String(userId)], 'call:handled', { callId: call.id, by: client.id });
        this.pushCall(tenantId, [String(userId)], { type: 'call_end', callId: call.id });
        this.emitCall(tenantId, [...call.members], 'call:joined', { callId: call.id, userId: String(userId), members: [...call.members] });
        if (before === 'ringing') {
            const ds = await this.databaseService.getTenantConnectionById(tenantId).catch(() => null);
            await ds?.query(`UPDATE call_sessions SET state = 'active', answered_at = now() WHERE id = $1`, [call.id]).catch(() => undefined);
        }
        return { ok: true, call: callView(call) };
    }

    @SubscribeMessage('call:decline')
    handleCallDecline(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.callId) return { ok: false, error: 'unauthorized' };
        const res = this.calls.decline(data.callId, tenantId, String(userId));
        if ('error' in res) return { ok: false, error: res.error };
        this.emitCall(tenantId, [String(userId)], 'call:handled', { callId: res.call.id, by: client.id });
        this.pushCall(tenantId, [String(userId)], { type: 'call_end', callId: res.call.id });
        this.emitCall(tenantId, [...res.call.members], 'call:declined', { callId: res.call.id, userId: String(userId) });
        if (res.ended) this.callEnded(res.call, res.ended);
        return { ok: true };
    }

    @SubscribeMessage('call:leave')
    handleCallLeave(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.callId) return { ok: false, error: 'unauthorized' };
        return this.leaveCall(tenantId, String(userId), data.callId);
    }

    private leaveCall(tenantId: string, userId: string, callId: string) {
        const res = this.calls.leave(callId, tenantId, userId);
        if ('error' in res) return { ok: false, error: res.error };
        if (res.ended) this.callEnded(res.call, res.ended);
        else this.emitCall(tenantId, [...res.call.members], 'call:left', { callId, userId });
        return { ok: true };
    }

    /** WebRTC offers, answers and ICE candidates, passed only between people in the same call. */
    @SubscribeMessage('call:signal')
    handleCallSignal(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string; to: string; data: unknown }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.callId || !data?.to) return { ok: false };
        if (!this.calls.canSignal(data.callId, tenantId, String(userId), String(data.to))) return { ok: false, error: 'forbidden' };
        this.emitCall(tenantId, [String(data.to)], 'call:signal', { callId: data.callId, from: String(userId), data: data.data });
        return { ok: true };
    }

    /** Microphone / camera on or off and screen sharing, shown to the others. */
    @SubscribeMessage('call:media')
    handleCallMedia(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string; audio: boolean; video: boolean; screen?: boolean }) {
        const { userId, tenantId } = client.data || {};
        const call = data?.callId ? this.calls.get(data.callId) : undefined;
        if (!userId || !tenantId || !call || call.tenantId !== tenantId || !call.members.has(String(userId))) return { ok: false };
        this.emitCall(tenantId, [...call.members].filter((m) => m !== String(userId)), 'call:media', { callId: call.id, userId: String(userId), audio: !!data.audio, video: !!data.video, screen: !!data.screen });
        return { ok: true };
    }

    /** Push to phones for a call; looked up when needed so the gateway works without notifications. */
    private pushCall(tenantId: string, userIds: string[], event: CallPushEvent) {
        let push: PushNotificationService | undefined;
        try {
            push = this.moduleRef.get(PushNotificationService, { strict: false });
        } catch {
            return;
        }
        void push?.sendCallPush(tenantId, userIds, event).catch(() => undefined);
    }

    /** Tells everyone, stores the outcome and leaves a line in the chat ("Missed voice call", "Video call · 3:12"). */
    private callEnded(call: Call, reason: CallEndReason) {
        this.emitCall(call.tenantId, this.calls.audience(call), 'call:ended', { callId: call.id, reason, duration: callDuration(call) });
        // Phones that rang through push stop ringing.
        this.pushCall(call.tenantId, call.invited, { type: 'call_end', callId: call.id });
        void (async () => {
            try {
                const ds = await this.databaseService.getTenantConnectionById(call.tenantId);
                await ds.query(
                    `UPDATE call_sessions SET state = 'ended', end_reason = $2, ended_at = now(), duration_seconds = $3 WHERE id = $1`,
                    [call.id, reason, callDuration(call)],
                );
                // Looked up at call time: MessagingService itself depends on this gateway.
                const messaging = this.moduleRef.get(MessagingService, { strict: false });
                await messaging.sendMessage(call.tenantId, call.startedBy, { conversationId: call.conversationId, content: callSummary(call), messageType: 'call' } as never);
            } catch {
                // The call itself is over for everyone; a missing summary line is not worth an error.
            }
        })();
    }

    // ── Emitters (server → client) ────────────────────────────────

    private emitToParticipants(tenantId: string, participantIds: string[], event: string, data: any) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit(event, data);
        }
    }

    notifyNewMessage(tenantId: string, conversationId: string, message: any, participantIds: string[]) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit('newMessage', message);
        }
        // Also emit to conversation room (for clients that joined the room)
        this.server.to(`conv:${conversationId}`).emit('newMessage', message);
    }

    notifyMessageEdited(tenantId: string, conversationId: string, message: any, participantIds: string[]) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit('messageEdited', message);
        }
    }

    notifyMessageDeleted(tenantId: string, conversationId: string, messageId: string, forEveryone: boolean, participantIds: string[]) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit('messageDeleted', { conversationId, messageId, forEveryone });
        }
    }

    notifyReactionUpdate(tenantId: string, conversationId: string, messageId: string, reactions: any[], participantIds: string[]) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit('reactionUpdated', { conversationId, messageId, reactions });
        }
    }

    notifyConversationUpdated(tenantId: string, conversationId: string, conversation: any, participantIds: string[]) {
        for (const userId of participantIds) {
            this.server.to(`user:${tenantId}:${userId}`).emit('conversationUpdated', conversation);
        }
    }

    notifyMessagesRead(tenantId: string, conversationId: string, readByUserId: string, participantIds: string[]) {
        for (const pId of participantIds) {
            if (pId !== readByUserId) {
                this.server.to(`user:${tenantId}:${pId}`).emit('messagesRead', {
                    conversationId,
                    readByUserId,
                    readAt: new Date(),
                });
            }
        }
    }
}
