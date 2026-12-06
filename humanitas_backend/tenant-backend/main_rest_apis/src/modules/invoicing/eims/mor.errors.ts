/**
 * MoR error codes and statuses as plain messages with the fix (AGENTS.md rule 28, EIMS_REFERENCE.md
 * §5.8). Codes from MoR's error list and the live integration's catalogue (tewosERP mor_client.py).
 */
export const MOR_ERRORS: Record<string, string> = {
  '4400': 'MoR refused the client id or secret. Check them in E-invoicing settings.',
  '4408': 'MoR refused the API key. Check it in E-invoicing settings.',
  '4411': 'The MoR session expired; signing in again.',
  '4412': 'The MoR refresh token is no longer valid; signing in again.',
  '4501': 'The MoR session expired; signing in again.',
  '67001': 'MoR has no certificate for this seller. Upload the INSA certificate in E-invoicing settings.',
  '67003': 'The INSA certificate has expired. Renew it and upload the new one.',
  '67008': 'The INSA certificate was revoked. Contact INSA.',
  '7001': 'MoR already has this document (duplicate IRN).',
  '7002': 'MoR says this invoice is already cancelled.',
  '7006': 'MoR says this invoice is cancelled; it cannot take a receipt.',
  '7008': 'This transaction type needs the buyer\'s TIN. Add the 10-digit TIN to the customer.',
  '7009': 'MoR cannot find this invoice, or it is already cancelled.',
  '7012': 'MoR found a rounding difference in the taxes.',
  '7014': 'A product has no MoR item code. Fix the product, then post again.',
  '7015': 'The invoice counter is out of sequence with MoR.',
  '7019': 'The previous IRN does not match MoR\'s last accepted document.',
  '7021': 'A credit or debit note needs the IRN of the invoice it corrects.',
  '7023': 'A unit of measure has no MoR unit code. Set it on the unit, then post again.',
  '7024': 'A tax code is not one MoR accepts.',
  '7030': 'The exchange rate is outside what MoR allows (it must be 1 or more).',
  '70031': 'This tax account (VAT or TOT) is not registered with MoR for the seller.',
};

export const MOR_STATUSES: Record<string, string> = {
  'SCHEMA ERROR': 'The document does not match MoR\'s format; a required field is missing or wrongly written.',
  SCHEMA_ERROR: 'The document does not match MoR\'s format; a required field is missing or wrongly written.',
  VALIDATION_ERROR: 'MoR refused some fields; see the details.',
  'GATEWAY ERROR': 'MoR\'s gateway refused the request. Check the address and the network.',
  UNAUTHORIZED: 'MoR did not accept the sign-in. Check the credentials and test the connection.',
};

/**
 * What MoR answered, as shown to the user: MoR's code, MoR's own detail, then how to fix it.
 * e.g. "MoR error 7014: Item code is invalid — A product has no MoR item code. Fix the product, then post again."
 */
export function morMessage(code: string | null | undefined, status?: string | null, detail?: string | null): string {
  const hint = (code && MOR_ERRORS[code]) || (status && MOR_STATUSES[status]) || null;
  const said = detail && String(detail).trim() ? String(detail).trim() : null;
  const head = code ? `MoR error ${code}` : status ? `MoR ${status}` : 'MoR refused the document';
  const body = [said, hint && hint !== said ? hint : null].filter(Boolean).join(' — ');
  return body ? `${head}: ${body}` : head;
}
