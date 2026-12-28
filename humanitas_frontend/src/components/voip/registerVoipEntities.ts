import { registerEntity } from '@/components/platform/entityRegistry';
import { getAuthHeaders } from '@/context/AuthContext';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3002/api/v1';

registerEntity({
  type: 'voip_call',
  label: 'Call',
  module: 'voip',
  permissions: { view: 'view_calls', create: 'create_calls' },
  inCommandPalette: true,
  search: async (query: string) => {
    const res = await fetch(
      `${API_BASE}/voip/calls?search=${encodeURIComponent(query)}&limit=15`,
      { headers: getAuthHeaders(), credentials: 'include' },
    );
    if (!res.ok) return [];
    const json = await res.json();
    return json.data ?? [];
  },
  toOption: (r: any) => ({
    id: r.id,
    label: `${r.direction === 'inbound' ? '←' : '→'} ${r.contact_name || r.to_number || r.from_number}`,
    description: `${r.status} · ${r.duration_seconds ?? 0}s`,
  }),
});
