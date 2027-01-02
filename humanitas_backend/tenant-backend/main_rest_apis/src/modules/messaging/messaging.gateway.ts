import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { GUEST_TOKEN_AUDIENCE, guestTokenSecret } from './calls/guest-token';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { isActiveParticipant } from './conversation-membership';
import { ModuleRef } from '@nestjs/core';
// Used only when a call ends (never while the classes load), so the import cycle is harmless.
import { MessagingService } from './messaging.service';
import { PushNotificationService } from '../notifications/push-notification.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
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

            const secret = this.configService.get<string>('JWT_SECRET') ?? '';
            let payload: any;
            try {
                payload = this.jwtService.verify(token, { secret });
                // A user token never carries the guest flag.
                if (payload?.guest) { client.disconnect(); return; }
            } catch {
                // External call guests: their own key and audience, accepted only here.
                payload = this.jwtService.verify(token, { secret: guestTokenSecret(secret), audience: GUEST_TOKEN_AUDIENCE });
                if (!payload?.guest || !String(payload.sub ?? '').startsWith('guest-')) { client.disconnect(); return; }
            }

            const userId = payload.sub;
            const tenantId = payload.tenantId;
            const userKey = `${tenantId}:${userId}`;

            client.join(`user:${userKey}`);
            client.data.userId = userId;
            client.data.tenantId = tenantId;
            client.data.isGuest = Boolean(payload.guest);
            client.data.displayName = payload.displayName ?? undefined;

            if (payload.guest) return;

            client.join(`tenant:${tenantId}`);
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
            const { userId, tenantId, isGuest } = client.data;
            if (!isGuest) {
                this.server.to(`tenant:${tenantId}`).emit('userStatus', { userId, isOnline: false });
            }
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
    async handleCallStart(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { conversationId: string; kind: CallKind; sourceModel?: string; sourceId?: string; e2ee?: boolean },
    ) {
        const { userId, tenantId, isGuest } = client.data || {};
        if (!userId || !tenantId || !data?.conversationId || isGuest) return { ok: false, error: 'unauthorized' };
        const kind: CallKind = data.kind === 'video' ? 'video' : 'audio';
        try {
            const ds = await this.databaseService.getTenantConnectionById(tenantId);
            const [conv] = await ds.query(`SELECT type FROM conversations WHERE id::text = $1`, [String(data.conversationId)]);
            if (!conv) return { ok: false, error: 'not_found' };
            if (conv.type === 'channel' || conv.type === 'broadcast') return { ok: false, error: 'not_in_channels' };
            const participants = await this.getParticipantIds(tenantId, data.conversationId);
            if (!participants.includes(String(userId))) return { ok: false, error: 'forbidden' };
            const res = this.calls.start({
                tenantId,
                conversationId: data.conversationId,
                kind,
                userId: String(userId),
                participants,
                direct: conv.type === 'direct',
                sourceModel: data.sourceModel ?? null,
                sourceId: data.sourceId ?? null,
                e2ee: data.e2ee ?? false,
            });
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
                `INSERT INTO call_sessions (id, conversation_id, started_by, kind, state, participants, source_model, source_id, e2ee_enabled)
                 VALUES ($1, $2, $3, $4, 'ringing', $5::uuid[], $6, $7::uuid, $8)`,
                [call.id, call.conversationId, call.startedBy, call.kind, [call.startedBy, ...call.invited], call.sourceModel ?? null, call.sourceId ?? null, call.e2ee],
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

    /** Raise or lower hand inside a call. */
    @SubscribeMessage('call:hand')
    handleCallHand(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string; raised: boolean }) {
        const { userId, tenantId } = client.data || {};
        if (!userId || !tenantId || !data?.callId) return { ok: false, error: 'unauthorized' };
        const res = this.calls.setHand(data.callId, tenantId, String(userId), !!data.raised);
        if ('error' in res) return { ok: false, error: res.error };
        this.emitCall(tenantId, [...res.call.members], 'call:hand', { callId: res.call.id, userId: String(userId), raised: !!data.raised, hands: [...res.call.hands] });
        return { ok: true };
    }

    /** Ephemeral reaction emoji inside a call. */
    @SubscribeMessage('call:reaction')
    handleCallReaction(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string; emoji: string }) {
        const { userId, tenantId } = client.data || {};
        const call = data?.callId ? this.calls.get(data.callId) : undefined;
        if (!userId || !tenantId || !call || call.tenantId !== tenantId || !call.members.has(String(userId))) return { ok: false };
        const emoji = String(data.emoji || '').slice(0, 8);
        if (!emoji) return { ok: false };
        this.emitCall(tenantId, [...call.members], 'call:reaction', { callId: call.id, userId: String(userId), emoji });
        return { ok: true };
    }

    /** Host controls: mute_all, remove, lock, unlock. */
    @SubscribeMessage('call:host')
    handleCallHost(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { callId: string; action: 'mute_all' | 'remove' | 'lock' | 'unlock'; targetUserId?: string },
    ) {
        const { userId, tenantId } = client.data || {};
        const call = data?.callId ? this.calls.get(data.callId) : undefined;
        if (!userId || !tenantId || !call || call.tenantId !== tenantId) return { ok: false, error: 'not_found' };
        if (call.startedBy !== String(userId)) return { ok: false, error: 'not_host' };

        if (data.action === 'mute_all') {
            const others = [...call.members].filter((m) => m !== String(userId));
            this.emitCall(tenantId, others, 'call:host_mute', { callId: call.id, by: String(userId) });
            return { ok: true };
        }
        if (data.action === 'lock' || data.action === 'unlock') {
            const locked = data.action === 'lock';
            this.calls.setLocked(call.id, tenantId, String(userId), locked);
            this.emitCall(tenantId, [...call.members], 'call:locked', { callId: call.id, locked });
            return { ok: true, locked };
        }
        if (data.action === 'remove' && data.targetUserId) {
            const target = String(data.targetUserId);
            const res = this.calls.removeMember(call.id, tenantId, String(userId), target);
            if ('error' in res) return { ok: false, error: res.error };
            this.emitCall(tenantId, [target], 'call:removed', { callId: call.id, by: String(userId) });
            if (res.ended) this.callEnded(res.call, res.ended);
            else this.emitCall(tenantId, [...res.call.members], 'call:left', { callId: call.id, userId: target });
            return { ok: true };
        }
        return { ok: false, error: 'invalid_action' };
    }

    /** Host admits or rejects an external guest waiting in the lobby. */
    @SubscribeMessage('call:lobby_admit')
    handleLobbyAdmit(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { callId: string; guestId: string; admit: boolean },
    ) {
        const { userId, tenantId, isGuest } = client.data || {};
        const call = data?.callId ? this.calls.get(data.callId) : undefined;
        if (!userId || !tenantId || isGuest || !call || call.tenantId !== tenantId) return { ok: false, error: 'not_found' };
        if (call.startedBy !== String(userId)) return { ok: false, error: 'not_host' };
        let admitted = !!data.admit;
        if (admitted) {
            const res = this.calls.admitGuest(call.id, tenantId, String(data.guestId));
            if ('error' in res) return { ok: false, error: res.error };
        }
        const targets = [...new Set([...call.members, String(data.guestId)])];
        this.emitCall(tenantId, targets, 'call:lobby_decision', {
            callId: call.id,
            guestId: data.guestId,
            admitted,
            members: [...call.members],
        });
        if (admitted) {
            this.emitCall(tenantId, [...call.members], 'call:joined', {
                callId: call.id,
                userId: String(data.guestId),
                members: [...call.members],
                isGuest: true,
            });
        }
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

                if (call.sourceModel && call.sourceId) {
                    const timeline = this.moduleRef.get(ActivityTimelineService, { strict: false });
                    await timeline?.record(call.tenantId, {
                        entityType: call.sourceModel,
                        entityId: call.sourceId,
                        eventType: 'interaction',
                        moduleKey: 'messaging',
                        actorId: call.startedBy,
                        summary: `${call.kind === 'video' ? 'Video' : 'Voice'} call in chat (${reason}, ${callDuration(call)}s)`,
                        payload: { call_id: call.id, kind: call.kind, reason, duration_seconds: callDuration(call), conversation_id: call.conversationId },
                    }).catch(() => undefined);
                }

                if (reason === 'missed') {
                    const notifications = this.moduleRef.get(NotificationsService, { strict: false });
                    for (const uid of call.invited) {
                        const channel = await notifications?.getEffectiveChannel(call.tenantId, uid, 'messaging_missed_call').catch(() => 'in_app');
                        if (channel === 'none') continue;
                        await notifications?.createNotification(call.tenantId, uid, {
                            type: 'messaging_missed_call',
                            referenceId: call.id,
                            title: `Missed ${call.kind} call`,
                            message: `You missed a ${call.kind} call in chat.`,
                            deep_link: `/chat?conversation=${call.conversationId}`,
                        }).catch(() => undefined);
                    }
                }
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
