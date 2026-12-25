// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

/**
 * What goes to INSA (ica@insa.gov.et) for an e-invoicing certificate, by INSA's December 2026
 * rules: the request file attached on its own (.csr, never zipped), the request form as a PDF
 * (never Word), the request type in the subject and body (New Certificate, Certificate Renewal,
 * Certificate Revocation), sent from the email that is in the request.
 */

export type InsaRequestType = 'new' | 'renewal' | 'revocation';
export const INSA_REQUEST_TYPE_LABELS: Record<InsaRequestType, string> = {
  new: 'New Certificate',
  renewal: 'Certificate Renewal',
  revocation: 'Certificate Revocation',
};

export interface InsaRequestDetails {
  requestType: InsaRequestType;
  tin: string;
  systemNumber: string;
  systemType: string;
  organization: string;
  department: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  contactAddress: string | null;
  softwareSupplier: string | null;
  /** The certificate being renewed or revoked (serial), when there is one. */
  currentSerial?: string | null;
  date: Date;
}

/** Why the form cannot be made yet, or null. */
export function insaDetailsProblem(d: InsaRequestDetails): string | null {
  if (!d.contactName?.trim()) return 'Enter the contact person for INSA';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.contactEmail ?? '')) return 'Enter the contact email (it must be the address in the request)';
  if (!d.contactPhone?.trim()) return 'Enter the contact telephone number';
  if (d.requestType === 'revocation' && !d.currentSerial) return 'Choose the certificate to revoke';
  return null;
}

/** "0012345678_SYS0000001.csr" */
export const csrFileName = (tin: string, systemNumber: string) => `${tin}_${systemNumber}.csr`;
export const formFileName = (tin: string, systemNumber: string) => `Request_Form_${tin}_${systemNumber}.pdf`;

export function insaEmail(d: InsaRequestDetails): { subject: string; text: string } {
  const type = INSA_REQUEST_TYPE_LABELS[d.requestType];
  const subject = `${type} - E-Invoice Certificate - TIN ${d.tin} - System ${d.systemNumber}`;
  const lines = [
    'Dear Admin,',
    '',
    `Request type: ${type}`,
    '',
    `Please find attached our ${d.requestType === 'revocation' ? 'certificate revocation request' : 'certificate request for E-Invoice'}:`,
    '',
    `1. Request Form (PDF): ${formFileName(d.tin, d.systemNumber)}`,
    ...(d.requestType === 'revocation' ? [] : [`2. CSR File: ${csrFileName(d.tin, d.systemNumber)}`]),
    '',
    `Organization: ${d.organization}`,
    `TIN: ${d.tin}`,
    `System number: ${d.systemNumber} (${d.systemType})`,
    ...(d.currentSerial ? [`Current certificate serial: ${d.currentSerial}`] : []),
    '',
    'Regards,',
    d.contactName,
    d.organization,
    [d.contactPhone, d.contactEmail].filter(Boolean).join(' | '),
  ];
  return { subject, text: lines.join('\r\n') };
}

/** The E-Invoice Digital Certificate Request Form, as a PDF. */
export function requestFormPdf(d: InsaRequestDetails): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: 'E-Invoice Digital Certificate Request Form', Author: d.organization } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const width = doc.page.width - 100;
    const ink = '#111111';
    const soft = '#555555';

    doc.font('Helvetica-Bold').fontSize(16).fillColor(ink).text('E-Invoice Digital Certificate Request Form', { align: 'center' });
    doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor(soft)
      .text(`Date: ${d.date.toISOString().slice(0, 10)}     Request type: ${INSA_REQUEST_TYPE_LABELS[d.requestType]}`, { align: 'center' });
    doc.moveDown(1);

    const section = (title: string) => {
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(ink).text(title);
      const y = doc.y + 2;
      doc.moveTo(50, y).lineTo(50 + width, y).lineWidth(0.7).strokeColor(ink).stroke();
      doc.moveDown(0.5);
    };
    const row = (label: string, value: string | null | undefined) => {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(label, 50, y, { width: 160 });
      doc.font('Helvetica').fontSize(10).fillColor(ink).text(value?.trim() || '-', 215, y, { width: width - 165 });
      const bottom = Math.max(doc.y, y + 14);
      doc.moveTo(215, bottom).lineTo(50 + width, bottom).lineWidth(0.3).strokeColor(soft).stroke();
      doc.y = bottom + 6;
      doc.x = 50;
    };

    section('Contact Person Information');
    row('Full Name:', d.contactName);
    row('Address:', d.contactAddress);
    row('Telephone No.:', d.contactPhone);
    row('e-mail address:', d.contactEmail);

    section('Tax Payer / Organization Information');
    row('Organization Name:', d.organization);
    row('Department / Establishment:', d.department);
    row('TIN:', d.tin);

    section('Invoice System Information');
    const cols = [{ t: 'No.', w: 40 }, { t: 'Establishment', w: 170 }, { t: 'System Type', w: 80 }, { t: 'System ID', w: 100 }, { t: 'Software Supplier', w: width - 390 }];
    let x = 50;
    let y = doc.y;
    doc.font('Helvetica-Bold').fontSize(9);
    for (const c of cols) {
      doc.rect(x, y, c.w, 20).lineWidth(0.6).strokeColor(ink).stroke();
      doc.fillColor(ink).text(c.t, x + 4, y + 6, { width: c.w - 8 });
      x += c.w;
    }
    y += 20;
    x = 50;
    doc.font('Helvetica').fontSize(9);
    const values = ['1', d.department, d.systemType, d.systemNumber, d.softwareSupplier ?? '-'];
    cols.forEach((c, i) => {
      doc.rect(x, y, c.w, 22).lineWidth(0.6).strokeColor(ink).stroke();
      doc.fillColor(ink).text(values[i], x + 4, y + 7, { width: c.w - 8, ellipsis: true, height: 12 });
      x += c.w;
    });
    doc.x = 50;
    doc.y = y + 30;

    section('Certificate Request');
    row('Purpose:', INSA_REQUEST_TYPE_LABELS[d.requestType]);
    row('Certificate subject:', `CN=${d.tin}, serialNumber=${d.systemNumber}, O=${d.organization}, OU=${d.department}, C=ET`);
    row('Key:', 'RSA 2048 bit, request signed with SHA-256');
    if (d.currentSerial) row('Current certificate serial:', d.currentSerial);

    doc.moveDown(2);
    const sy = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor(ink);
    doc.text('Name and signature of the authorized person', 50, sy + 30, { width: 230 });
    doc.moveTo(50, sy + 26).lineTo(280, sy + 26).lineWidth(0.6).strokeColor(ink).stroke();
    doc.text('Official stamp', 330, sy + 30, { width: 200 });
    doc.moveTo(330, sy + 26).lineTo(50 + width, sy + 26).lineWidth(0.6).strokeColor(ink).stroke();
    doc.end();
  });
}
