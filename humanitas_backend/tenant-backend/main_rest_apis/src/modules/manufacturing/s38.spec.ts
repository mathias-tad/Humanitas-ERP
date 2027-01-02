import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { LabService } from './lab.service';
import { IotService } from './iot.service';
import { EnergyService } from './energy.service';
import { ComplianceService } from './compliance.service';
import { StandardsService } from './standards.service';
import { TradeService } from './trade.service';
import { ParksService } from './parks.service';
import { SectorTemplatesService } from './sector-templates.service';
import { ExciseStampsService } from './excise-stamps.service';
import { AiManufacturingService } from './ai-manufacturing.service';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = {
    query,
    calls,
    transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)),
  };
  return conn;
}

const scopeQueries: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
];

const adminCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'abebe@example.com', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: 'c1', branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};

const year = new Date().getFullYear();
const testDate = `${year}-06-15`;

function makeDb(conn: ReturnType<typeof fakeConn>): DatabaseService {
  return { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
}

// ── Lab Service ─────────────────────────────────────────────────────

describe('LabService', () => {
  it('lists test methods with paging and scope', async () => {
    const rows = [{ id: 'tm1', name: 'Moisture Content', code: 'MC-01', method_type: 'chemical', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_lab_test_methods/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new LabService(makeDb(conn));
    const result = await svc.listTestMethods(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a test method', async () => {
    const row = { id: 'tm2', name: 'pH Analysis', code: 'PH-01', method_type: 'chemical', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_lab_test_methods/, () => [row]],
    ]);
    const svc = new LabService(makeDb(conn));
    const result = await svc.createTestMethod(adminCtx, { name: 'pH Analysis', code: 'PH-01', category: 'chemical' } as never);
    expect(result).toBeDefined();
  });

  it('lists retained samples', async () => {
    const rows = [{ id: 'rs1', batch_number: 'B001', product_id: 'p1', status: 'stored', collection_date: testDate }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_retained_samples/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new LabService(makeDb(conn));
    const result = await svc.listSamples(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── IoT Service ─────────────────────────────────────────────────────

describe('IotService', () => {
  it('lists devices', async () => {
    const rows = [{ id: 'd1', name: 'Temp Sensor 01', protocol: 'mqtt', status: 'online', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_iot_devices/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new IotService(makeDb(conn), { send: jest.fn() } as never);
    const result = await svc.listDevices(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a device', async () => {
    const row = { id: 'd2', name: 'Pressure Sensor', protocol: 'opcua', status: 'offline', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_iot_devices/, () => [row]],
    ]);
    const svc = new IotService(makeDb(conn), { send: jest.fn() } as never);
    const result = await svc.createDevice(adminCtx, { name: 'Pressure Sensor', protocol: 'opcua' } as never);
    expect(result).toBeDefined();
  });

  it('lists alerts', async () => {
    const rows = [{ id: 'a1', device_id: 'd1', severity: 'warning', message: 'Threshold exceeded', acknowledged: false }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_iot_alerts/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new IotService(makeDb(conn), { send: jest.fn() } as never);
    const result = await svc.listAlerts(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Energy Service ──────────────────────────────────────────────────

describe('EnergyService', () => {
  it('lists meters', async () => {
    const rows = [{ id: 'm1', name: 'Main Electricity', meter_type: 'electricity', unit: 'kWh', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_energy_meters/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new EnergyService(makeDb(conn));
    const result = await svc.listMeters(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a meter', async () => {
    const row = { id: 'm2', name: 'Water Meter', meter_type: 'water', unit: 'm3', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_energy_meters/, () => [row]],
    ]);
    const svc = new EnergyService(makeDb(conn));
    const result = await svc.createMeter(adminCtx, { name: 'Water Meter', meter_type: 'water', unit: 'm3' } as never);
    expect(result).toBeDefined();
  });

  it('lists generator logs', async () => {
    const rows = [{ id: 'gl1', generator_name: 'Gen-01', event_type: 'start', fuel_litres: '50.00', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_generator_logs/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new EnergyService(makeDb(conn));
    const result = await svc.listGeneratorLogs(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Compliance Service ──────────────────────────────────────────────

describe('ComplianceService', () => {
  it('lists batch records', async () => {
    const rows = [{ id: 'br1', batch_number: 'BR-001', status: 'draft', record_type: 'production', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_batch_records/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new ComplianceService(makeDb(conn));
    const result = await svc.listBatchRecords(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a cleaning log', async () => {
    const row = { id: 'cl1', cleaning_type: 'routine', status: 'pending', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_cleaning_logs/, () => [row]],
    ]);
    const svc = new ComplianceService(makeDb(conn));
    const result = await svc.createCleaningLog(adminCtx, { cleaning_type: 'routine', started_at: `${testDate}T08:00:00Z` } as never);
    expect(result).toBeDefined();
  });

  it('lists deviation logs', async () => {
    const rows = [{ id: 'dl1', severity: 'major', status: 'open', description: 'Temperature excursion', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_deviation_logs/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new ComplianceService(makeDb(conn));
    const result = await svc.listDeviationLogs(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Standards Service ───────────────────────────────────────────────

describe('StandardsService', () => {
  it('lists product standards', async () => {
    const rows = [{ id: 'ps1', standard_number: 'ES 101', standard_title: 'Wheat flour', status: 'active', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_product_standards/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new StandardsService(makeDb(conn));
    const result = await svc.listProductStandards(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists ES mark authorizations', async () => {
    const rows = [{ id: 'es1', product_id: 'p1', authorization_number: 'ESM-001', status: 'active', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_es_mark_authorizations/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new StandardsService(makeDb(conn));
    const result = await svc.listEsMarkAuthorizations(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists conformity certificates', async () => {
    const rows = [{ id: 'cc1', certificate_number: 'ECAE-001', issuing_body: 'ECAE', status: 'valid', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_conformity_certificates/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new StandardsService(makeDb(conn));
    const result = await svc.listConformityCertificates(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Trade Service ───────────────────────────────────────────────────

describe('TradeService', () => {
  it('lists LC allocations', async () => {
    const rows = [{ id: 'lc1', lc_number: 'LC-001', status: 'pending', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_lc_allocations/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new TradeService(makeDb(conn));
    const result = await svc.listLcAllocations(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists customs declarations', async () => {
    const rows = [{ id: 'cd1', declaration_number: 'CD-001', declaration_type: 'import', status: 'filed', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_customs_declarations/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new TradeService(makeDb(conn));
    const result = await svc.listCustomsDeclarations(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists export permits', async () => {
    const rows = [{ id: 'ep1', permit_number: 'EP-001', status: 'issued', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_export_permits/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new TradeService(makeDb(conn));
    const result = await svc.listExportPermits(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists coffee traceability records', async () => {
    const rows = [{ id: 'ct1', lot_number: 'LOT-001', ecx_grade: 'Q1', processing_method: 'washed', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_coffee_traceability/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new TradeService(makeDb(conn));
    const result = await svc.listCoffeeTraceability(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Parks Service ───────────────────────────────────────────────────

describe('ParksService', () => {
  it('lists park registrations', async () => {
    const rows = [{ id: 'pr1', park_name: 'Bole Lemi Industrial Park', status: 'active', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_park_registrations/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new ParksService(makeDb(conn));
    const result = await svc.listRegistrations(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists park reports', async () => {
    const rows = [{ id: 'rp1', park_id: 'pr1', report_type: 'production', status: 'draft', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_park_reports/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new ParksService(makeDb(conn));
    const result = await svc.listReports(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('lists effluent logs', async () => {
    const rows = [{ id: 'el1', effluent_type: 'wastewater', parameter: 'BOD', measured_value: '45.5', compliant: true, company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_effluent_logs/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new ParksService(makeDb(conn));
    const result = await svc.listEffluentLogs(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });
});

// ── Company-scope denial: user of company B gets "not found" on company-A records ──

const companyBScopeQueries: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c2' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c2', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const companyBCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u2', email: 'kebede@example.com', tenantId: 't1', tenantSlug: 't', role: 'user', permissions: ['*'] },
  companyHeader: 'c2', branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};

describe('Company-scope denial: update/delete across services', () => {
  it('ComplianceService.updateBatchRecord returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_batch_records/, () => []],
    ]);
    const svc = new ComplianceService(makeDb(conn));
    await expect(svc.updateBatchRecord(companyBCtx, 'rec-c1', { notes: 'x' })).rejects.toThrow(/not found/i);
  });

  it('ComplianceService.deleteBatchRecord returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/DELETE FROM mrp_batch_records/, () => []],
    ]);
    const svc = new ComplianceService(makeDb(conn));
    await expect(svc.deleteBatchRecord(companyBCtx, 'rec-c1')).rejects.toThrow(/not found/i);
  });

  it('EnergyService.updateMeter returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_energy_meters/, () => []],
    ]);
    const svc = new EnergyService(makeDb(conn));
    await expect(svc.updateMeter(companyBCtx, 'meter-c1', { name: 'x' } as never)).rejects.toThrow(/not found/i);
  });

  it('EnergyService.deleteAllocation returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/DELETE FROM mrp_energy_allocations/, () => []],
    ]);
    const svc = new EnergyService(makeDb(conn));
    await expect(svc.deleteAllocation(companyBCtx, 'alloc-c1')).rejects.toThrow(/not found/i);
  });

  it('IotService.updateDevice returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_iot_devices/, () => []],
    ]);
    const svc = new IotService(makeDb(conn), { createNotification: jest.fn() } as never);
    await expect(svc.updateDevice(companyBCtx, 'dev-c1', { name: 'x' } as never)).rejects.toThrow(/not found/i);
  });

  it('IotService.deleteDevice returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/SELECT id FROM mrp_iot_devices/, () => []],
    ]);
    const svc = new IotService(makeDb(conn), { createNotification: jest.fn() } as never);
    await expect(svc.deleteDevice(companyBCtx, 'dev-c1')).rejects.toThrow(/not found/i);
  });

  it('LabService.updateTestMethod returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_lab_test_methods/, () => []],
    ]);
    const svc = new LabService(makeDb(conn));
    await expect(svc.updateTestMethod(companyBCtx, 'tm-c1', { name: 'x' } as never)).rejects.toThrow(/not found/i);
  });

  it('LabService.deleteStudy returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/SELECT id FROM mrp_stability_studies/, () => []],
    ]);
    const svc = new LabService(makeDb(conn));
    await expect(svc.deleteStudy(companyBCtx, 'study-c1')).rejects.toThrow(/not found/i);
  });

  it('ParksService.updateRegistration returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_park_registrations/, () => []],
    ]);
    const svc = new ParksService(makeDb(conn));
    await expect(svc.updateRegistration(companyBCtx, 'park-c1', { park_name: 'x' })).rejects.toThrow(/not found/i);
  });

  it('ParksService.deleteReport returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/DELETE FROM mrp_park_reports/, () => []],
    ]);
    const svc = new ParksService(makeDb(conn));
    await expect(svc.deleteReport(companyBCtx, 'rpt-c1')).rejects.toThrow(/not found/i);
  });

  it('SectorTemplatesService.updateTemplate returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_sector_templates/, () => []],
    ]);
    const svc = new SectorTemplatesService(makeDb(conn));
    await expect(svc.updateTemplate(companyBCtx, 'tpl-c1', { name: 'x' })).rejects.toThrow(/not found/i);
  });

  it('StandardsService.updateProductStandard returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_product_standards/, () => []],
    ]);
    const svc = new StandardsService(makeDb(conn));
    await expect(svc.updateProductStandard(companyBCtx, 'ps-c1', { notes: 'x' })).rejects.toThrow(/not found/i);
  });

  it('StandardsService.deleteConformityCertificate returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/DELETE FROM mrp_conformity_certificates/, () => []],
    ]);
    const svc = new StandardsService(makeDb(conn));
    await expect(svc.deleteConformityCertificate(companyBCtx, 'cc-c1')).rejects.toThrow(/not found/i);
  });

  it('TradeService.updateLcAllocation returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_lc_allocations/, () => []],
    ]);
    const svc = new TradeService(makeDb(conn));
    await expect(svc.updateLcAllocation(companyBCtx, 'lc-c1', { notes: 'x' })).rejects.toThrow(/not found/i);
  });

  it('TradeService.deleteBuyerCompliance returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/DELETE FROM mrp_buyer_compliance/, () => []],
    ]);
    const svc = new TradeService(makeDb(conn));
    await expect(svc.deleteBuyerCompliance(companyBCtx, 'bc-c1')).rejects.toThrow(/not found/i);
  });

  it('ExciseStampsService.updateStamp returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/UPDATE mrp_excise_stamps/, () => []],
    ]);
    const svc = new ExciseStampsService(makeDb(conn));
    await expect(svc.updateStamp(companyBCtx, 'stamp-c1', { stamp_number: 'x' })).rejects.toThrow(/not found/i);
  });

  it('ExciseStampsService.deleteStamp returns not-found for other company', async () => {
    const conn = fakeConn([
      ...companyBScopeQueries,
      [/SELECT id.*FROM mrp_excise_stamps/, () => []],
    ]);
    const svc = new ExciseStampsService(makeDb(conn));
    await expect(svc.deleteStamp(companyBCtx, 'stamp-c1')).rejects.toThrow(/not found/i);
  });
});

// ── AI Manufacturing Service ────────────────────────────────────────

describe('AiManufacturingService', () => {
  it('lists planning runs', async () => {
    const rows = [{ id: 'ap1', run_type: 'schedule_suggestion', status: 'completed', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_ai_planning_runs/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new AiManufacturingService(makeDb(conn));
    const result = await svc.listPlanningRuns(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a planning run', async () => {
    const row = { id: 'ap2', run_type: 'capacity_analysis', status: 'pending', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_ai_planning_runs/, () => [row]],
    ]);
    const svc = new AiManufacturingService(makeDb(conn));
    const result = await svc.createPlanningRun(adminCtx, { run_type: 'capacity_analysis' } as never);
    expect(result).toBeDefined();
  });

  it('lists quality analyses', async () => {
    const rows = [{ id: 'qa1', analysis_type: 'anomaly_detection', status: 'completed', company_id: 'c1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_ai_quality_analyses/, () => rows],
      [/count\(\*\)/, () => [{ total: 1 }]],
    ]);
    const svc = new AiManufacturingService(makeDb(conn));
    const result = await svc.listQualityAnalyses(adminCtx, { page: 1, limit: 40 });
    expect(result).toBeDefined();
  });

  it('creates a quality analysis', async () => {
    const row = { id: 'qa2', analysis_type: 'capa_draft', status: 'pending', company_id: 'c1' };
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO mrp_ai_quality_analyses/, () => [row]],
    ]);
    const svc = new AiManufacturingService(makeDb(conn));
    const result = await svc.createQualityAnalysis(adminCtx, { analysis_type: 'capa_draft' } as never);
    expect(result).toBeDefined();
  });
});
