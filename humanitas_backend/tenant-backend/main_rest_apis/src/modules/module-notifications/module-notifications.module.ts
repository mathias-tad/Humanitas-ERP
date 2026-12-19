import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ModuleNotificationsService } from './module-notifications.service';

/**
 * Notifications of the ERP modules (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM):
 * categories in Notification preferences, events every minute and daily digests (featureslist §25).
 */
@Module({
  imports: [DatabaseModule, NotificationsModule],
  providers: [ModuleNotificationsService],
  exports: [ModuleNotificationsService],
})
export class ModuleNotificationsModule {}
