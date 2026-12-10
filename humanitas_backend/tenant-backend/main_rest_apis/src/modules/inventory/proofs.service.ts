import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { getUploadsDir, randomUploadName } from '../messaging/upload-utils';
import { sniffFile } from '../products/product-structure';
import { storageErrorMessage } from '../products/product-media.service';
import { InventoryBase, ENTITY } from './inventory.base';
import { MAX_PROOF_PHOTOS, MAX_PROOF_PHOTO_BYTES, MAX_SIGNATURE_BYTES, cleanPosition, takesProof } from './proofs.rules';

export interface ProofFile {
  data: Buffer;
  filename?: string;
}

/** A form field as text: trimmed, null when empty or not text. */
const text = (v: unknown): string | null => (typeof v === 'string' ? v.trim() || null : null);

export interface ProofFields {
  recipient_name?: string;
  recipient_phone?: string;
  notes?: string;
  latitude?: string | number;
  longitude?: string | number;
}

/**
 * Proof of delivery (featureslist §4): on a delivery to a customer (or its Ship step) the driver
 * records who received the goods, their signature, up to three photos and where it happened.
 * Files are stored like product pictures (sniffed, random names, under uploads/delivery-proofs).
 */
@Injectable()
export class DeliveryProofsService extends InventoryBase {
  private readonly logger = new Logger(DeliveryProofsService.name);
  uploadsRoot = () => getUploadsDir();

  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async get(ctx: CatalogContext, transferId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_transfers', transferId, 'transfer');
    return this.proofOf(conn, transferId);
  }

  /** Records (or replaces) who received the goods, with their signature (PNG or JPEG). */
  async sign(ctx: CatalogContext, transferId: string, signature: ProofFile | null, fields: ProofFields) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<Record<string, unknown>>(conn, scope, 'inventory_transfers', transferId, 'transfer');
    const problem = takesProof(t as { transfer_type: string; step?: string | null; state?: string | null });
    if (problem) throw new BadRequestException(problem);
    const name = text(fields.recipient_name);
    if (!name) throw new BadRequestException('Write the name of the person who received the goods');
    if (name.length > 150) throw new BadRequestException('The name is too long');
    if (!signature?.data?.length) throw new BadRequestException('The recipient must sign');
    if (signature.data.length > MAX_SIGNATURE_BYTES) throw new BadRequestException('The signature picture is too large');
    const sniffed = sniffFile(signature.data, 'png');
    if (!sniffed || sniffed.kind !== 'image') throw new BadRequestException('The signature must be a PNG or JPEG picture');
    const stored = await this.store(ctx, signature.data, sniffed.mime === 'image/png' ? 'png' : 'jpg', 'sig');
    const pos = cleanPosition(fields.latitude, fields.longitude);
    await conn.query(
      `INSERT INTO inventory_delivery_proofs
         (transfer_id, recipient_name, recipient_phone, notes, signature_path, latitude, longitude, captured_by, captured_at, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9, $10)
       ON CONFLICT (transfer_id) DO UPDATE SET recipient_name = EXCLUDED.recipient_name, recipient_phone = EXCLUDED.recipient_phone,
             notes = EXCLUDED.notes, signature_path = EXCLUDED.signature_path, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
             captured_by = EXCLUDED.captured_by, captured_at = now()`,
      [transferId, name, text(fields.recipient_phone)?.slice(0, 30) ?? null, text(fields.notes)?.slice(0, 1000) ?? null,
        stored, pos.latitude, pos.longitude, ctx.user?.sub ?? null, t.company_id ?? null, t.branch_id ?? null],
    );
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `Transfer ${t.name}: delivered to ${name} (signed)`);
    return this.proofOf(conn, transferId);
  }

  /** Adds a photo (JPEG, PNG or WebP) to the proof; the signature comes first. */
  async addPhoto(ctx: CatalogContext, transferId: string, photo: ProofFile | null) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<Record<string, unknown>>(conn, scope, 'inventory_transfers', transferId, 'transfer');
    const proof = await this.proofOf(conn, transferId);
    if (!proof) throw new BadRequestException('Take the signature first');
    if (!photo?.data?.length) throw new BadRequestException('Take a photo');
    if (photo.data.length > MAX_PROOF_PHOTO_BYTES) throw new BadRequestException('The photo is larger than 5 MB');
    const photos = (proof.photo_paths as string[] | null) ?? [];
    if (photos.length >= MAX_PROOF_PHOTOS) throw new BadRequestException(`A delivery can have up to ${MAX_PROOF_PHOTOS} photos`);
    const sniffed = sniffFile(photo.data, 'jpg');
    if (!sniffed || sniffed.kind !== 'image') throw new BadRequestException('This is not a JPEG, PNG or WebP picture');
    const ext = sniffed.mime === 'image/png' ? 'png' : sniffed.mime === 'image/webp' ? 'webp' : 'jpg';
    const stored = await this.store(ctx, photo.data, ext, 'pod');
    await conn.query(
      `UPDATE inventory_delivery_proofs SET photo_paths = COALESCE(photo_paths, '[]'::jsonb) || to_jsonb($2::text) WHERE transfer_id = $1`,
      [transferId, stored],
    );
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `Transfer ${t.name}: delivery photo added`);
    return this.proofOf(conn, transferId);
  }

  private async proofOf(conn: Queryable, transferId: string) {
    const [p] = await conn.query(
      `SELECT d.transfer_id, d.recipient_name, d.recipient_phone, d.notes, d.signature_path, d.photo_paths, d.latitude, d.longitude,
              d.captured_at, u.full_name AS captured_by_name
         FROM inventory_delivery_proofs d LEFT JOIN users u ON u.id = d.captured_by
        WHERE d.transfer_id = $1`,
      [transferId],
    );
    return p ?? null;
  }

  private async store(ctx: CatalogContext, data: Buffer, ext: string, prefix: string): Promise<string> {
    const tenantDir = ctx.tenantId.replace(/[^a-zA-Z0-9-]/g, '');
    const stored = randomUploadName(prefix, `.${ext}`);
    try {
      const dir = path.join(this.uploadsRoot(), 'delivery-proofs', tenantDir);
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(path.join(dir, stored), data);
    } catch (err) {
      this.logger.error(`Saving a delivery proof failed: ${(err as Error)?.message}`);
      throw new InternalServerErrorException(storageErrorMessage(err));
    }
    return `/uploads/delivery-proofs/${tenantDir}/${stored}`;
  }
}


