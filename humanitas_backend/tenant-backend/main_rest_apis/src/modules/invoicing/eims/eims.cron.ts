import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../../auth/entities/tenant.entity';
import { EimsService } from './eims.service';
import { EimsCertificatesService } from './eims-certificates.service';

/**
 * Every minute, send what is waiting for MoR in every tenant: documents MoR did not answer (with
 * backoff), queued documents and pending receipts (EIMS_REFERENCE.md §5.5). Runs only on the worker
 * (ENABLE_CRON=true), like the other schedulers.
 */
@Injectable()
export class EimsCron {
  private readonly logger = new Logger('EimsCron');
  private busy = false;

  constructor(
    private readonly eims: EimsService,
    private readonly certificates: EimsCertificatesService,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.busy) return;
    this.busy = true;
    try {
      const tenants = await this.tenants.find({ where: { is_active: true } });
      for (const t of tenants) {
        await this.eims.processTenant(t.id).catch((e: unknown) => this.logger.error(`E-invoicing queue for ${t.slug}: ${(e as Error).message}`));
      }
    } catch (e) {
      this.logger.error(`E-invoicing queue run failed: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  /** Every morning at 07:10 (Addis Ababa): warn about INSA certificates that expire soon or have expired. */
  @Cron('10 7 * * *', { timeZone: 'Africa/Addis_Ababa' })
  async certificateExpiry(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true') return;
    const tenants = await this.tenants.find({ where: { is_active: true } }).catch(() => [] as Tenant[]);
    for (const t of tenants) {
      await this.certificates.checkExpiry(t.id, t.slug).catch((e: unknown) => this.logger.error(`Certificate expiry check for ${t.slug}: ${(e as Error).message}`));
    }
  }
}
