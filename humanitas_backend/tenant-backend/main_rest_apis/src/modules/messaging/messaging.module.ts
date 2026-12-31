import { Module, OnModuleInit } from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { MessagingController } from './messaging.controller';
import { MessagingGateway } from './messaging.gateway';
import { MessageEncryptionService } from './encryption/message-encryption.service';
import { CallsV2Service } from './calls/calls-v2.service';
import { CallGuestPublicController, CallsV2Controller } from './calls/calls-v2.controller';
import { registerNotificationCategories } from '../notifications/dto/notification-preferences.dto';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

@Module({
    imports: [
        DatabaseModule,
        AuthModule,
        UsersModule,
        ConfigModule,
        JwtModule.register({}), // We need JwtService for Gateway
    ],
    controllers: [MessagingController, CallsV2Controller, CallGuestPublicController],
    providers: [MessagingService, MessagingGateway, MessageEncryptionService, CallsV2Service],
    exports: [MessagingService, CallsV2Service],
})
export class MessagingModule implements OnModuleInit {
    onModuleInit() {
        registerNotificationCategories([
            {
                key: 'messaging_missed_call',
                module: 'messaging',
                permission: 'use_messaging',
                label: 'Missed Chat Calls',
                description: 'Notify when an incoming voice or video call in chat is missed.',
                group: 'Personal & Self-Service',
            },
        ]);
    }
}
