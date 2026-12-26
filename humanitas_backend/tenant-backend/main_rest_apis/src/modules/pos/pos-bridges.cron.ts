import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import type { CatalogContext } from '../../common/records/record-context';
import { PosOrderService } from './pos-order.service';

@Injectable()
export class PosBridgesCron {
  private readonly logger = new Logger('PosBridgesCron');
  private busy = false;

  constructor(
    private readonly orders: PosOrderService,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.busy) return;
    this.busy = true;
    try {
      const tenants = await this.tenants.find({ where: { is_active: true } });
      for (const t of tenants) {
        try {
          const ctx = {
            tenantId: t.id,
            // A background job has no user: users.id and create_uid are uuid columns, so no fake id
            // ('system' failed every run). Owner role sees every company and branch.
            user: {
              sub: undefined, email: 'system@cron', tenantId: t.id,
              tenantSlug: t.slug ?? '', role: 'owner', permissions: ['*'],
            },
            companyHeader: undefined,
            branchHeader: undefined,
          } as unknown as CatalogContext;
          await this.orders.retryPendingBridges(ctx);
        } catch (e) {
          this.logger.error(`POS bridge retry for ${t.slug}: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.logger.error(`POS bridge retry run failed: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }
}
