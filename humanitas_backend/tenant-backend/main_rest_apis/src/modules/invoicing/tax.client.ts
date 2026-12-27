import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { internalServiceHeaders } from '../ai/internal-service-headers';
import type { TaxResult, TransactionType } from './invoicing.rules';

export interface TaxLineInput {
  quantity: number | string;
  unit_price: number | string;
  discount_percent?: number | string | null;
  /** A fixed discount on the line (used by the engine when discount_percent is 0). */
  discount_amount?: number | string | null;
  excise_rate?: number | string | null;
  tax_code: string;
}

/**
 * Taxes are computed by the Python calculation service (AGENTS.md rules 8 and 28): one calculator,
 * in MoR's order, for quotations, orders, invoices and (later) POS and the online store. NestJS
 * only stores the figures it returns. Unlike valuation, the answer is needed now: when the engine
 * cannot be reached the caller keeps the document with `totals_stale` and refuses to send, confirm
 * or post it until the figures are in. Modules built on Invoicing (Sales) use this same client.
 */
@Injectable()
export class TaxClient {
  private readonly logger = new Logger('TaxClient');

  constructor(private readonly config: ConfigService) {}

  async calculate(tenantId: string, transactionType: TransactionType, lines: TaxLineInput[]): Promise<TaxResult> {
    const url = `${this.config.get<string>('CALCULATION_SERVICE_URL') || 'http://localhost:8000'}/api/sales/taxes`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': tenantId, ...internalServiceHeaders(this.config) },
        body: JSON.stringify({ transaction_type: transactionType, lines }),
        signal: AbortSignal.timeout(8_000),
      });
    } catch (e) {
      this.logger.warn(`sales tax call failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('The tax calculator is not reachable right now; the totals will be updated when it is back');
    }
    if (res.status === 422) {
      const body = (await res.json().catch(() => ({}))) as { detail?: string };
      throw new BadRequestException(body.detail ?? 'The tax calculator refused these lines');
    }
    if (!res.ok) {
      this.logger.warn(`sales tax call returned ${res.status}`);
      throw new ServiceUnavailableException('The tax calculator could not price this document right now; try again in a moment');
    }
    return (await res.json()) as TaxResult;
  }
}
