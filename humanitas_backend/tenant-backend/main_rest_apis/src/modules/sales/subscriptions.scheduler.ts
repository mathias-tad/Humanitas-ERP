import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { SubscriptionsService } from './subscriptions.service';
import { errorMessage, errorStack } from '../../common/errors';

@Injectable()
export class SubscriptionsScheduler {
  private readonly logger = new Logger('SubscriptionsScheduler');
  private busy = false;

  constructor(
    @InjectRepository(Tenant)
    private readonly tenants: Repository<Tenant>,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Cron('0 2 * * *')
  async handleDailyInvoicing() {
    if (process.env.ENABLE_CRON !== 'true') return;
    if (this.busy) { this.logger.warn('Previous subscription run still in progress, skipping'); return; }
    this.busy = true;
    try {
      const tenants = await this.tenants.find({ where: { is_active: true } });
      for (const tenant of tenants) {
        try {
          await this.subscriptions.processTenantSubscriptions(tenant.id);
        } catch (e) {
          this.logger.error(`Subscription processing failed for ${tenant.slug}: ${errorMessage(e)}`, errorStack(e));
        }
      }
    } finally {
      this.busy = false;
    }
  }
}
