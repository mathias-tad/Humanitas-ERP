import { Injectable } from '@nestjs/common';
import { TaxClient } from '../invoicing/tax.client';

export type { TaxLineInput } from '../invoicing/tax.client';

/**
 * Sales prices its quotations and orders with the one tax client (AGENTS.md rules 8 and 28), which
 * lives in Invoicing, the module Sales builds on (module map, rule 30).
 */
@Injectable()
export class SalesTaxClient extends TaxClient {}
