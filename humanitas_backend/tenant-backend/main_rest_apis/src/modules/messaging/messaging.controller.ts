import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import {
    Controller, Get, Post, Patch, Delete, Put,
    Body, Param, Query, UseGuards, Request,
    BadRequestException, ForbiddenException,
} from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import { MessagingService } from './messaging.service';
import { iceServers } from './calls/ice-servers';
import { DatabaseService } from '../database/database.service';
import { isActiveParticipant } from './conversation-membership';
import { assertAllowedExtension, getUploadsDir, randomUploadName } from './upload-utils';
import { CreateConversationDto } from './dto/create-conversation.dto';
import {
    SendMessageDto, EditMessageDto, ReactMessageDto,
    UpdateGroupDto, AddMembersDto, UpdateMemberRoleDto,
    DeleteMessageQueryDto, SearchUsersQueryDto,
} from './dto/send-message.dto';
import { UpdateMessagingSettingsDto } from './dto/update-messaging-settings.dto';
import { RequestChatAccessDto, RespondChatAccessDto, SetRoleRestrictionsDto, ToggleChatOverrideDto, GrantDirectAccessDto } from './dto/chat-access-grant.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@Controller('messaging')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('messaging')
@RequirePermissions('use_messaging')
export class MessagingController {
    constructor(
        private readonly messagingService: MessagingService,
        private readonly databaseService: DatabaseService,
    ) { }

    // ─────────────────────── CALLS ───────────────────────
    /** STUN/TURN servers for voice and video calls (TURN credentials are per user and short-lived). */
    @Get('calls/ice-servers')
    callIceServers(@Request() req: AuthenticatedRequest) {
        return { iceServers: iceServers(process.env, String(req.user.sub)) };
    }

    // ─────────────────────── CONVERSATIONS ───────────────────────
    @Post('conversations')
    create(@Request() req: AuthenticatedRequest, @Body() dto: CreateConversationDto) {
        return this.messagingService.createConversation(req.user.tenantId, req.user.sub, dto);
    }

    @Get('conversations')
    findAll(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getConversations(req.user.tenantId, req.user.sub);
    }

    @Get('conversations/:id')
    findOne(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.messagingService.getConversation(req.user.tenantId, req.user.sub, id);
    }

    @Patch('conversations/:id')
    updateConversation(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateGroupDto) {
        return this.messagingService.updateConversation(req.user.tenantId, req.user.sub, id, dto);
    }

    @Post('conversations/:id/members')
    addMembers(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: AddMembersDto) {
        return this.messagingService.addMembers(req.user.tenantId, req.user.sub, id, dto);
    }

    @Delete('conversations/:id/members/:userId')
    removeMember(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Param('userId') userId: string) {
        return this.messagingService.removeMember(req.user.tenantId, req.user.sub, id, userId);
    }

    @Patch('conversations/:id/members/:userId/role')
    updateMemberRole(
        @Request() req: AuthenticatedRequest,
        @Param('id') id: string,
        @Param('userId') userId: string,
        @Body() dto: UpdateMemberRoleDto,
    ) {
        return this.messagingService.updateMemberRole(req.user.tenantId, req.user.sub, id, userId, dto);
    }

    @Post('conversations/:id/read')
    markAsRead(@Request() req: AuthenticatedRequest, @Param('id') conversationId: string) {
        return this.messagingService.markConversationAsRead(req.user.tenantId, req.user.sub, conversationId);
    }

    // ─────────────────────── MESSAGES ─────────────────────────────
    @Get('conversations/:id/messages')
    getMessages(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.messagingService.getMessages(req.user.tenantId, req.user.sub, id);
    }

    @Post('messages')
    sendMessage(@Request() req: AuthenticatedRequest, @Body() dto: SendMessageDto) {
        return this.messagingService.sendMessage(req.user.tenantId, req.user.sub, dto);
    }

    @Patch('messages/:id')
    editMessage(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: EditMessageDto) {
        return this.messagingService.editMessage(req.user.tenantId, req.user.sub, id, dto);
    }

    @Delete('messages/:id')
    deleteMessage(
        @Request() req: AuthenticatedRequest,
        @Param('id') id: string,
        @Query() query: DeleteMessageQueryDto,
    ) {
        const isForEveryone = query.forEveryone === 'true' || query.forEveryone === '1' || (query.forEveryone as any) === true;
        return this.messagingService.deleteMessage(
            req.user.tenantId, req.user.sub, id,
            isForEveryone,
        );
    }

    @Post('messages/:id/forward')
    forwardMessage(
        @Request() req: AuthenticatedRequest,
        @Param('id') id: string,
        @Body() body: { conversationIds: string[] },
    ) {
        return this.messagingService.forwardMessage(req.user.tenantId, req.user.sub, id, body.conversationIds);
    }

    @Post('conversations/:id/avatar')
    async uploadConversationAvatar(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
        try {
            // In NestJS+Fastify the decorated @Request() is already the Fastify request
            // Only members of the conversation may change its avatar
            const ds = await this.databaseService.getTenantConnectionById(req.user.tenantId);
            if (!(await isActiveParticipant(ds, id, req.user.sub))) {
                throw new ForbiddenException('You are not a member of this conversation');
            }

            const data = await req.file();
            if (!data) throw new BadRequestException('No file uploaded');

            const ext = assertAllowedExtension(data.filename, true);
            const buffer = await data.toBuffer();
            if (!buffer || buffer.length === 0) throw new BadRequestException('Empty file');

            const filename = randomUploadName('conv', ext);
            await fs.promises.writeFile(path.join(getUploadsDir(), filename), buffer);

            const avatarUrl = `/uploads/${filename}`;
            return this.messagingService.updateConversation(
                req.user.tenantId, req.user.sub, id,
                { avatarUrl } as UpdateGroupDto,
            );
        } catch (err) {
            if (err instanceof BadRequestException || err instanceof ForbiddenException) throw err;
            throw new BadRequestException(`Failed to upload avatar: ${err.message}`);
        }
    }

    @Post('messages/:id/react')
    reactToMessage(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: ReactMessageDto) {
        return this.messagingService.reactToMessage(req.user.tenantId, req.user.sub, id, dto);
    }

    @Post('upload')
    async uploadFile(@Request() req: AuthenticatedRequest) {
        try {
            const data = await req.file();
            if (!data) throw new BadRequestException('No file uploaded');
            const ext = assertAllowedExtension(data.filename);
            const buffer = await data.toBuffer();
            if (!buffer || buffer.length === 0) throw new BadRequestException('Empty file');

            const filename = randomUploadName('msg', ext);
            await fs.promises.writeFile(path.join(getUploadsDir(), filename), buffer);

            return { url: `/uploads/${filename}`, filename };
        } catch (err) {
            if (err instanceof BadRequestException) throw err;
            throw new BadRequestException(`Upload failed: ${err.message}`);
        }
    }

    // ─────────────────────── USERS SEARCH ─────────────────────────
    @Get('users/search')
    searchUsers(@Request() req: AuthenticatedRequest, @Query() query: SearchUsersQueryDto) {
        return this.messagingService.searchUsers(req.user.tenantId, query.q ?? '', req.user.sub);
    }

    // ─────────────────────── SETTINGS ─────────────────────────────
    @Get('settings')
    getSettings(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getSettings(req.user.tenantId, req.user.sub);
    }

    @Patch('settings')
    updateSettings(@Request() req: AuthenticatedRequest, @Body() dto: UpdateMessagingSettingsDto) {
        return this.messagingService.updateSettings(req.user.tenantId, req.user.sub, dto);
    }


    // ─────────────────────── ACCESS CHECK & REQUESTS ────────────────
    @Get('access-check/:targetUserId')
    checkAccess(@Request() req: AuthenticatedRequest, @Param('targetUserId') targetUserId: string) {
        return this.messagingService.checkDirectChatAccess(req.user.tenantId, req.user.sub, targetUserId);
    }

    @Post('access-requests')
    requestAccess(@Request() req: AuthenticatedRequest, @Body() dto: RequestChatAccessDto) {
        return this.messagingService.requestDirectChatAccess(req.user.tenantId, req.user.sub, dto);
    }

    @Get('access-requests/incoming')
    getIncomingRequests(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getIncomingAccessRequests(req.user.tenantId, req.user.sub);
    }

    @Get('access-requests/sent')
    getSentRequests(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getMySentAccessRequests(req.user.tenantId, req.user.sub);
    }

    @Post('access-requests/:id/respond')
    respondAccessRequest(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: RespondChatAccessDto) {
        return this.messagingService.respondDirectChatAccess(req.user.tenantId, req.user.sub, id, dto);
    }

    @Patch('self-override')
    toggleSelfOverride(@Request() req: AuthenticatedRequest, @Body() dto: ToggleChatOverrideDto) {
        return this.messagingService.toggleDirectChatOverride(req.user.tenantId, req.user.sub, dto.allowOverride);
    }

    @Get('role-restrictions')
    getRoleRestrictions(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getRoleRestrictions(req.user.tenantId);
    }

    @Put('role-restrictions')
    setRoleRestrictions(@Request() req: AuthenticatedRequest, @Body() dto: SetRoleRestrictionsDto) {
        return this.messagingService.setRoleRestrictions(req.user.tenantId, req.user.sub, dto);
    }



    @Post('access-grants/proactive')
    grantProactiveAccess(@Request() req: AuthenticatedRequest, @Body() dto: GrantDirectAccessDto) {
        return this.messagingService.grantDirectAccessToEmployee(req.user.tenantId, req.user.sub, dto);
    }

    @Delete('access-grants/revoke/:id')
    revokeAccess(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.messagingService.revokeDirectAccess(req.user.tenantId, req.user.sub, id);
    }

    @Get('access-grants/active')
    getActiveGrants(@Request() req: AuthenticatedRequest) {
        return this.messagingService.getActiveGrantsForMe(req.user.tenantId, req.user.sub);
    }

}
