import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PlmService } from './plm.service';
import {
  ECO_PERMISSIONS,
  BOM_VERSION_PERMISSIONS,
  PROCESS_RECIPE_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateEcoDto,
  UpdateEcoDto,
  ListEcosQueryDto,
  CreateEcoLineDto,
  CreateBomVersionDto,
  UpdateBomVersionDto,
  ListBomVersionsQueryDto,
  CreateProcessRecipeDto,
  UpdateProcessRecipeDto,
  ListProcessRecipesQueryDto,
  CreateRecipeParameterDto,
  UpdateRecipeParameterDto,
} from './manufacturing.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';

@Controller('manufacturing/plm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class PlmController {
  constructor(private readonly plm: PlmService) {}

  // ── ECO ──────────────────────────────────────────────────────────────

  @Get('ecos')
  @RequirePermissions(ECO_PERMISSIONS.view)
  listEcos(@Req() req: AuthenticatedRequest, @Query() query: ListEcosQueryDto) {
    return this.plm.listEcos(catalogContext(req), query);
  }

  @Get('ecos/:id')
  @RequirePermissions(ECO_PERMISSIONS.view)
  getEco(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.plm.getEco(catalogContext(req), id);
  }

  @Post('ecos')
  @RequirePermissions(ECO_PERMISSIONS.create)
  createEco(@Req() req: AuthenticatedRequest, @Body() dto: CreateEcoDto) {
    return this.plm.createEco(catalogContext(req), dto);
  }

  @Patch('ecos/:id')
  @RequirePermissions(ECO_PERMISSIONS.edit)
  updateEco(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateEcoDto) {
    return this.plm.updateEco(catalogContext(req), id, dto);
  }

  @Post('eco-lines')
  @RequirePermissions(ECO_PERMISSIONS.edit)
  addEcoLine(@Req() req: AuthenticatedRequest, @Body() dto: CreateEcoLineDto) {
    return this.plm.addEcoLine(catalogContext(req), dto);
  }

  // ── BoM Versions ─────────────────────────────────────────────────────

  @Get('bom-versions')
  @RequirePermissions(BOM_VERSION_PERMISSIONS.view)
  listBomVersions(@Req() req: AuthenticatedRequest, @Query() query: ListBomVersionsQueryDto) {
    return this.plm.listBomVersions(catalogContext(req), query);
  }

  @Post('bom-versions')
  @RequirePermissions(BOM_VERSION_PERMISSIONS.create)
  createBomVersion(@Req() req: AuthenticatedRequest, @Body() dto: CreateBomVersionDto) {
    return this.plm.createBomVersion(catalogContext(req), dto);
  }

  @Patch('bom-versions/:id')
  @RequirePermissions(BOM_VERSION_PERMISSIONS.edit)
  updateBomVersion(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateBomVersionDto) {
    return this.plm.updateBomVersion(catalogContext(req), id, dto);
  }

  // ── Process Recipes ──────────────────────────────────────────────────

  @Get('recipes')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.view)
  listProcessRecipes(@Req() req: AuthenticatedRequest, @Query() query: ListProcessRecipesQueryDto) {
    return this.plm.listProcessRecipes(catalogContext(req), query);
  }

  @Get('recipes/:id')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.view)
  getProcessRecipe(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.plm.getProcessRecipe(catalogContext(req), id);
  }

  @Post('recipes')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.create)
  createProcessRecipe(@Req() req: AuthenticatedRequest, @Body() dto: CreateProcessRecipeDto) {
    return this.plm.createProcessRecipe(catalogContext(req), dto);
  }

  @Patch('recipes/:id')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.edit)
  updateProcessRecipe(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateProcessRecipeDto) {
    return this.plm.updateProcessRecipe(catalogContext(req), id, dto);
  }

  @Delete('recipes/:id')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.delete)
  deleteProcessRecipe(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.plm.deleteProcessRecipe(catalogContext(req), id);
  }

  // ── Recipe Parameters ────────────────────────────────────────────────

  @Post('recipe-parameters')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.edit)
  addRecipeParameter(@Req() req: AuthenticatedRequest, @Body() dto: CreateRecipeParameterDto) {
    return this.plm.addRecipeParameter(catalogContext(req), dto);
  }

  @Patch('recipe-parameters/:id')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.edit)
  updateRecipeParameter(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateRecipeParameterDto) {
    return this.plm.updateRecipeParameter(catalogContext(req), id, dto);
  }

  @Delete('recipe-parameters/:id')
  @RequirePermissions(PROCESS_RECIPE_PERMISSIONS.edit)
  deleteRecipeParameter(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.plm.deleteRecipeParameter(catalogContext(req), id);
  }
}
