import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { TRANSFER_PERMISSIONS as T } from './inventory.permissions';
import { DeliveryProofsService } from './proofs.service';

type Part = { toBuffer(): Promise<Buffer>; filename?: string; file?: { truncated?: boolean }; fields?: Record<string, { value?: string } | undefined> };

/** Reads the one file of a multipart request and its text fields. */
async function filePart(req: AuthenticatedRequest): Promise<{ data: Buffer; filename?: string; fields: Record<string, string | undefined> } | null> {
  const part = (await (req as unknown as { file?: () => Promise<Part | undefined> }).file?.()) ?? null;
  if (!part) return null;
  const data = await part.toBuffer();
  if (part.file?.truncated) throw new BadRequestException('The file is larger than 5 MB');
  const fields: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(part.fields ?? {})) fields[k] = (v as { value?: string } | undefined)?.value;
  return { data, filename: part.filename, fields };
}

/** Proof of delivery on a transfer (featureslist §4). */
@Controller('inventory/transfers')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryDeliveryProofsController {
  constructor(private readonly proofs: DeliveryProofsService) {}

  @Get(':id/proof')
  @RequirePermissions(T.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.proofs.get(catalogContext(req), id);
  }

  /** multipart/form-data: file (the signature, PNG), recipient_name, recipient_phone, notes, latitude, longitude. */
  @Post(':id/proof')
  @RequirePermissions(T.validate)
  async sign(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const part = await filePart(req);
    return this.proofs.sign(catalogContext(req), id, part ? { data: part.data, filename: part.filename } : null, part?.fields ?? {});
  }

  /** multipart/form-data: file (a photo of the goods at the customer). */
  @Post(':id/proof/photos')
  @RequirePermissions(T.validate)
  async photo(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const part = await filePart(req);
    return this.proofs.addPhoto(catalogContext(req), id, part ? { data: part.data, filename: part.filename } : null);
  }
}
