import { api } from '@/lib/api';
import { registerEntity } from '@/components/platform/entityRegistry';
import { type Bom, type ManufacturingOrder, type WorkCenter } from '@/hooks/useManufacturing';
import { type Paged } from '@/hooks/useProducts';

registerEntity<WorkCenter>({
  type: 'work_center',
  label: 'work center',
  module: 'manufacturing',
  permissions: { view: 'view_work_centers', create: 'create_work_centers' },
  search: (query) =>
    api
      .get<Paged<WorkCenter>>(`/manufacturing/work-centers${query.trim() ? `?search=${encodeURIComponent(query.trim())}&limit=20` : '?limit=20'}`)
      .then((r) => r.data),
  toOption: (wc) => ({
    id: wc.id,
    label: wc.name,
    description: [wc.code, wc.active ? null : 'Archived'].filter(Boolean).join(' · ') || undefined,
  }),
  quickCreate: (text) => {
    const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || 'WC';
    return api.post<WorkCenter>('/manufacturing/work-centers', { name: text, code, capacity: 1, time_efficiency: 100, costs_per_hour: 0 });
  },
});

registerEntity<Bom>({
  type: 'bom',
  label: 'bill of materials',
  module: 'manufacturing',
  permissions: { view: 'view_boms', create: 'create_boms' },
  search: (query) =>
    api
      .get<Paged<Bom>>(`/manufacturing/boms${query.trim() ? `?search=${encodeURIComponent(query.trim())}&limit=20` : '?limit=20'}`)
      .then((r) => r.data),
  toOption: (b) => ({
    id: b.id,
    label: `${b.product_name} (v${b.version})`,
    description: b.bom_type,
  }),
});

registerEntity<ManufacturingOrder>({
  type: 'manufacturing_order',
  label: 'manufacturing order',
  module: 'manufacturing',
  permissions: { view: 'view_manufacturing_orders', create: 'create_manufacturing_orders' },
  search: (query) =>
    api
      .get<Paged<ManufacturingOrder>>(`/manufacturing/orders${query.trim() ? `?search=${encodeURIComponent(query.trim())}&limit=20` : '?limit=20'}`)
      .then((r) => r.data),
  toOption: (mo) => ({
    id: mo.id,
    label: mo.name,
    description: [mo.product_name, mo.state].filter(Boolean).join(' · ') || undefined,
  }),
});
