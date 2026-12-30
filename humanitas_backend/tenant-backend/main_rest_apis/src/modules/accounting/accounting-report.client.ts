import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { internalServiceHeaders } from '../ai/internal-service-headers';

export interface ReportScope {
  company_ids?: string[];
  branch_ids?: string[];
}

@Injectable()
export class AccountingReportClient {
  private readonly logger = new Logger('AccountingReportClient');

  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return `${this.config.get<string>('CALCULATION_SERVICE_URL') || 'http://localhost:8000'}/api/accounting`;
  }

  private async post<T>(path: string, tenantId: string, body: Record<string, unknown>): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': tenantId, ...internalServiceHeaders(this.config) },
        body: JSON.stringify({ tenant_id: tenantId, ...body }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      this.logger.warn(`accounting report call to ${path} failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('The report engine is not reachable; try again shortly');
    }
    if (!res.ok) {
      this.logger.warn(`accounting report ${path} returned ${res.status}`);
      throw new ServiceUnavailableException('The report engine could not compute this report right now');
    }
    return (await res.json()) as T;
  }

  trialBalance(tenantId: string, dateFrom: string | null, dateTo: string, scope: ReportScope = {}) {
    return this.post('/trial-balance', tenantId, { date_from: dateFrom, date_to: dateTo, ...scope });
  }

  profitAndLoss(tenantId: string, dateFrom: string, dateTo: string, scope: ReportScope = {}) {
    return this.post('/profit-and-loss', tenantId, { date_from: dateFrom, date_to: dateTo, ...scope });
  }

  balanceSheet(tenantId: string, dateTo: string, scope: ReportScope = {}) {
    return this.post('/balance-sheet', tenantId, { date_to: dateTo, ...scope });
  }

  ebitda(tenantId: string, dateFrom: string, dateTo: string, scope: ReportScope = {}, codes: {
    depreciation_account_codes?: string[];
    amortization_account_codes?: string[];
    interest_account_codes?: string[];
    tax_account_codes?: string[];
  } = {}) {
    return this.post('/ebitda', tenantId, { date_from: dateFrom, date_to: dateTo, ...scope, ...codes });
  }

  cashFlow(tenantId: string, dateFrom: string, dateTo: string, scope: ReportScope = {}) {
    return this.post('/cash-flow', tenantId, { date_from: dateFrom, date_to: dateTo, ...scope });
  }

  consolidated(tenantId: string, dateTo: string, companyIds?: string[]) {
    return this.post('/consolidated', tenantId, { date_to: dateTo, company_ids: companyIds });
  }

  intercompanyEliminations(tenantId: string, dateFrom: string | null, dateTo: string, companyIds?: string[]) {
    return this.post('/intercompany-eliminations', tenantId, { date_from: dateFrom, date_to: dateTo, company_ids: companyIds });
  }
}
