import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ContactsModule } from '../contacts/contacts.module';
import {
  CrmActivitiesController, CrmComplaintsController, CrmCustomersController, CrmFeedbackController,
  CrmLeadsController, CrmOpportunitiesController,
  CrmReportsController, CrmSetupController, CrmTargetsController, CrmTeamsController,
  CrmTerritoriesController, CrmWebFormsController,
} from './crm.controllers';
import { CrmLeadsService } from './crm-leads.service';
import { CrmOpportunitiesService } from './crm-opportunities.service';
import { CrmActivitiesService } from './crm-activities.service';
import { CrmSetupService } from './crm-setup.service';
import { CrmImportService } from './crm-import.service';
import { CrmFollowUpsService } from './crm-follow-ups.service';
import { CrmRoutingService } from './crm-routing.service';
import { CrmTeamsService } from './crm-teams.service';
import { CrmComplaintsService } from './crm-complaints.service';
import { CrmReportsService } from './crm-reports.service';
import { CrmWebFormsService } from './crm-web-forms.service';
import { CrmCustomersService } from './crm-customers.service';
import { CrmFeedbackService } from './crm-feedback.service';
import { CrmRemindersService } from './crm-reminders.service';
import { CrmPublicController } from './crm-public.controller';

/** CRM (featureslist §4.1): leads, opportunities and pipelines, activities, teams, complaints, reports. Contacts come from ContactsModule. */
@Module({
  imports: [DatabaseModule, NotificationsModule, ApprovalsModule, TypeOrmModule.forFeature([Tenant]), ContactsModule],
  controllers: [
    CrmLeadsController, CrmOpportunitiesController, CrmActivitiesController, CrmSetupController,
    CrmTeamsController, CrmTerritoriesController, CrmTargetsController,
    CrmComplaintsController, CrmCustomersController, CrmFeedbackController,
    CrmReportsController, CrmWebFormsController, CrmPublicController,
  ],
  providers: [
    CrmLeadsService, CrmOpportunitiesService, CrmActivitiesService, CrmSetupService,
    CrmImportService, CrmFollowUpsService, CrmRoutingService,
    CrmTeamsService, CrmComplaintsService, CrmReportsService, CrmWebFormsService,
    CrmCustomersService, CrmFeedbackService, CrmRemindersService,
  ],
  exports: [CrmLeadsService, CrmOpportunitiesService, CrmActivitiesService, CrmSetupService, CrmTeamsService, CrmComplaintsService, CrmRemindersService],
})
export class CrmModule {}
