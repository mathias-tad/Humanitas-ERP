import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const navigate = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
  useParams: () => ({ id: 'mo-1' }),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  NavLink: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock('@/components/inventory/ActiveScopeBanner', () => ({
  ActiveScopeBanner: () => null,
}));

vi.mock('@/lib/shortcuts', () => ({
  useShortcuts: () => {},
  shortcutHint: (label: string) => label,
}));

vi.mock('@/lib/errors', () => ({
  errorMessage: (e: unknown) => String(e),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('@/components/platform/InfiniteList', () => ({
  LoadMore: () => null,
}));

let permSet = new Set<string>();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    hasPermission: (p: string) => permSet.has(p) || permSet.has('*'),
  }),
}));

const mockMO = {
  id: 'mo-1',
  name: 'MO00001',
  state: 'draft' as const,
  product_name: 'Widget',
  product_sku: 'W-01',
  bom_product_name: 'Widget BoM',
  quantity: 10,
  quantity_produced: 0,
  uom_name: 'pcs',
  priority: 'normal',
  scheduled_start: '2027-01-15T00:00:00Z',
  scheduled_end: '2027-01-20T00:00:00Z',
  origin: null,
  notes: null,
  consume_lines: [],
  produce_lines: [],
};

let mockOrderData: typeof mockMO | null = { ...mockMO };
let mockOrderState: string = 'draft';

vi.mock('@/hooks/useManufacturing', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  return {
    MO_STATES: ['draft', 'confirmed', 'progress', 'done', 'cancelled'],
    MO_STATE_LABELS: { draft: 'Draft', confirmed: 'Confirmed', progress: 'In Progress', done: 'Done', cancelled: 'Cancelled' },
    WO_STATE_LABELS: { pending: 'Pending', ready: 'Ready', progress: 'In Progress', done: 'Done', cancelled: 'Cancelled' },
    useInfiniteManufacturingOrders: () => ({
      rows: [{ id: 'mo-1', name: 'MO00001', state: 'draft', product_name: 'Widget', quantity: 10, quantity_produced: 0 }],
      hasMore: false,
      loadMore: vi.fn(),
      isLoading: false,
    }),
    useManufacturingOrder: () => ({
      data: mockOrderData ? { ...mockOrderData, state: mockOrderState } : null,
      isLoading: false,
    }),
    useWorkOrders: () => ({ data: { data: [] } }),
    useQualityChecks: () => ({ data: { data: [] } }),
    useConfirmManufacturingOrder: mutation,
    useStartManufacturingOrder: mutation,
    useProduceManufacturingOrder: mutation,
    useDoneManufacturingOrder: mutation,
    useCancelManufacturingOrder: mutation,
  };
});

import ManufacturingOrdersPage from './ManufacturingOrdersPage';
import ManufacturingOrderDetailPage from './ManufacturingOrderDetailPage';

describe('ManufacturingOrdersPage', () => {
  it('renders the page title', () => {
    permSet = new Set(['*']);
    render(<ManufacturingOrdersPage />);
    expect(screen.getAllByText('Manufacturing Orders').length).toBeGreaterThanOrEqual(1);
  });

  it('shows the New order button when user has create permission', () => {
    permSet = new Set(['create_manufacturing_orders']);
    render(<ManufacturingOrdersPage />);
    expect(screen.getByText('New order')).toBeTruthy();
  });

  it('hides the New order button without create permission', () => {
    permSet = new Set();
    render(<ManufacturingOrdersPage />);
    expect(screen.queryByText('New order')).toBeNull();
  });
});

describe('ManufacturingOrderDetailPage', () => {
  beforeEach(() => {
    mockOrderData = { ...mockMO };
    mockOrderState = 'draft';
  });

  it('shows Confirm and Cancel buttons for draft orders with edit permission', () => {
    permSet = new Set(['edit_manufacturing_orders']);
    mockOrderState = 'draft';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Confirm')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('shows Start Production and Cancel for confirmed orders', () => {
    permSet = new Set(['edit_manufacturing_orders']);
    mockOrderState = 'confirmed';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Start Production')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('shows Record Production and Mark Done for in-progress orders', () => {
    permSet = new Set(['edit_manufacturing_orders']);
    mockOrderState = 'progress';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Record Production')).toBeTruthy();
    expect(screen.getByText('Mark Done')).toBeTruthy();
  });

  it('shows no action buttons for done orders', () => {
    permSet = new Set(['edit_manufacturing_orders']);
    mockOrderState = 'done';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.queryByText('Confirm')).toBeNull();
    expect(screen.queryByText('Start Production')).toBeNull();
    expect(screen.queryByText('Record Production')).toBeNull();
    expect(screen.queryByText('Mark Done')).toBeNull();
  });

  it('hides action buttons when user lacks edit permission', () => {
    permSet = new Set();
    mockOrderState = 'draft';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.queryByText('Confirm')).toBeNull();
    expect(screen.queryByText('Cancel')).toBeNull();
  });

  it('shows not-found message when order data is null', () => {
    permSet = new Set(['*']);
    mockOrderData = null;
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Manufacturing order not found.')).toBeTruthy();
  });
});
