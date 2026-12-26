import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsCertificatesService } from './eims-certificates.service';
import { GenerateCertificateRequestDto, InstallCertificateDto, RequestFormQueryDto, SendInsaRequestDto } from './eims.dto';

/** Fastify's reply (the API runs on Fastify: header(), not setHeader()). */
type Reply = { header(name: string, value: string): unknown };

/**
 * INSA certificates (E-invoicing settings -> Certificates). Generating keys, sending to INSA,
 * installing and switching certificates are admin-only (manage_einvoicing); the request file and
 * the form hold no secret. One permission per endpoint (rule 27).
 */
@Controller('invoicing/e-invoicing/certificates')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsCertificatesController {
  constructor(private readonly certs: EimsCertificatesService) {}

  @Get()
  @RequirePermissions(E.view)
  overview(@Request() req: AuthenticatedRequest) {
    return this.certs.overview(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(E.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.get(catalogContext(req), id);
  }

  @Get(':id/request.csr')
  @RequirePermissions(E.manage)
  @Header('Content-Type', 'application/pkcs10')
  async csr(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Reply) {
    const f = await this.certs.csrFile(catalogContext(req), id);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.content;
  }

  @Get(':id/request-form.pdf')
  @RequirePermissions(E.manage)
  @Header('Content-Type', 'application/pdf')
  async form(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: RequestFormQueryDto, @Res({ passthrough: true }) res: Reply) {
    const f = await this.certs.requestForm(catalogContext(req), id, q.request_type);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.pdf;
  }

  @Post('generate')
  @RequirePermissions(E.manage)
  generate(@Request() req: AuthenticatedRequest, @Body() dto: GenerateCertificateRequestDto) {
    return this.certs.generate(catalogContext(req), dto);
  }

  @Post(':id/send-to-insa')
  @RequirePermissions(E.manage)
  send(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendInsaRequestDto) {
    return this.certs.sendToInsa(catalogContext(req), id, dto);
  }

  @Post(':id/install')
  @RequirePermissions(E.manage)
  install(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InstallCertificateDto) {
    return this.certs.install(catalogContext(req), id, dto);
  }

  @Post(':id/activate')
  @RequirePermissions(E.manage)
  activate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.activate(catalogContext(req), id);
  }
}
