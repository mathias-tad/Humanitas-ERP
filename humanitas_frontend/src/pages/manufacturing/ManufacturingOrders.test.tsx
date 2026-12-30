import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const navigate = vi.fn();

let routeParams: Record<string, string | undefined> = { id: 'mo-1' };

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
  useParams: () => routeParams,
  useSearchParams: () => [new URLSearchParams()],
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  NavLink: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock('@/components/inventory/ActiveScopeBanner', () => ({
  ActiveScopeBanner: () => null,
}));

vi.mock('@/components/platform/CompanyBranchSelect', () => ({
  CompanyBranchSelect: () => null,
}));

// A plain input stands in for the search picker: typing sets the id.
vi.mock('@/components/platform/EntityPicker', () => ({
  EntityPicker: ({ id, value, onChange, disabled }: { id?: string; value: string | null; onChange: (v: string | null) => void; disabled?: boolean }) => (
    <input data-testid={id} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} />
  ),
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

// The record as GET /manufacturing/orders/:id returns it (strings for numerics, as Postgres sends them).
const mockMO = {
  id: 'mo-1',
  name: 'MO00001',
  state: 'draft' as string,
  product_id: 'p-1',
  product_name: 'Widget',
  product_sku: 'W-01',
  bom_id: 'bom-1',
  bom_reference: 'WID-STD',
  quantity: '10.0000',
  quantity_produced: '0.0000',
  uom_name: 'pcs',
  priority: 'normal',
  date_planned: '2027-01-15T00:00:00Z',
  date_deadline: '2027-01-20T00:00:00Z',
  date_start: null,
  date_finished: null,
  origin: null,
  notes: null,
  consume_lines: [
    { id: 'cl-1', product_id: 'p-2', product_name: 'Leg', product_sku: null, uom_name: 'pcs', quantity_planned: '40.0000', quantity_consumed: '8.0000' },
  ],
  produce_lines: [] as unknown[],
  work_orders: [
    { id: 'wo-1', name: 'Assembly', work_center_name: 'Bench', state: 'progress', duration_expected: '30', duration_actual: '0' },
  ],
};

let mockOrderData: typeof mockMO | null = { ...mockMO };
let mockOrderState: string = 'draft';
const produceMutate = vi.fn();
const createMutateAsync = vi.fn();
const createBomMutateAsync = vi.fn();
let mockBom: Record<string, unknown> | null = null;

vi.mock('@/hooks/useManufacturing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useManufacturing')>();
  const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false });
  return {
    MO_STATES: actual.MO_STATES,
    MO_STATE_LABELS: actual.MO_STATE_LABELS,
    WO_STATE_LABELS: actual.WO_STATE_LABELS,
    MO_PRIORITY_LABELS: actual.MO_PRIORITY_LABELS,
    QC_CHECK_TYPE_LABELS: actual.QC_CHECK_TYPE_LABELS,
    QC_RESULT_LABELS: actual.QC_RESULT_LABELS,
    BOM_TYPE_LABELS: actual.BOM_TYPE_LABELS,
    num: actual.num,
    useInfiniteManufacturingOrders: () => ({
      rows: [{ id: 'mo-1', name: 'MO00001', state: 'draft', product_name: 'Widget', quantity: 10, quantity_produced: 0 }],
      hasMore: false,
      loadMore: vi.fn(),
      isLoading: false,
    }),
    useManufacturingOrder: () => ({
      data: mockOrderData ? { ...mockOrderData, state: mockOrderState } : null,
      isLoading: false,
      refetch: vi.fn(),
    }),
    useWorkOrders: () => ({ data: { data: [] } }),
    useQualityChecks: () => ({ data: { data: [] } }),
    useConfirmManufacturingOrder: mutation,
    useStartManufacturingOrder: mutation,
    useProduceManufacturingOrder: () => ({ mutate: produceMutate, isPending: false }),
    useDoneManufacturingOrder: mutation,
    useCancelManufacturingOrder: mutation,
    useStartWorkOrder: mutation,
    usePauseWorkOrder: mutation,
    useFinishWorkOrder: mutation,
    useCreateManufacturingOrder: () => ({ mutateAsync: createMutateAsync, isPending: false }),
    useUpdateManufacturingOrder: mutation,
    useBomsByProduct: (productId?: string) => ({
      data: { data: productId ? [{ id: 'bom-1', reference: 'WID-STD', version: 1, quantity: '1', uom_name: 'pcs', active: true, is_current: true }] : [] },
      isLoading: false,
    }),
    useBom: () => ({ data: mockBom, isLoading: false }),
    useCreateBom: () => ({ mutateAsync: createBomMutateAsync, isPending: false }),
    useUpdateBom: mutation,
  };
});

import ManufacturingOrdersPage from './ManufacturingOrdersPage';
import ManufacturingOrderDetailPage from './ManufacturingOrderDetailPage';
import ManufacturingOrderFormPage from './ManufacturingOrderFormPage';
import BomFormPage from './BomFormPage';
import { fireEvent, waitFor } from '@testing-library/react';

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
    routeParams = { id: 'mo-1' };
    mockOrderData = { ...mockMO };
    mockOrderState = 'draft';
    produceMutate.mockReset();
  });

  const allMoPermissions = ['edit_manufacturing_orders', 'confirm_manufacturing_orders', 'start_manufacturing_orders',
    'produce_manufacturing_orders', 'cancel_manufacturing_orders', 'start_work_orders', 'pause_work_orders', 'finish_work_orders'];

  it('shows Confirm and Cancel buttons for draft orders with edit permission', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'draft';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Confirm')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('shows Start production and Cancel for confirmed orders', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'confirmed';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Start production')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('shows Produce for in-progress orders, and Mark as done once any quantity is produced', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'progress';
    mockOrderData = { ...mockMO, quantity_produced: '2.0000' };
    const { unmount } = render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Produce')).toBeTruthy();
    // 2 of 10: "Mark as done" shows (opens backorder dialog for partial production).
    expect(screen.getByText('Mark as done')).toBeTruthy();
    // Part of the order is produced: it can no longer be cancelled.
    expect(screen.queryByText('Cancel')).toBeNull();
    unmount();
    // 0 produced: Mark as done should NOT show.
    mockOrderData = { ...mockMO, quantity_produced: '0.0000' };
    const { unmount: unmount2 } = render(<ManufacturingOrderDetailPage />);
    expect(screen.queryByText('Mark as done')).toBeNull();
    unmount2();
    mockOrderData = { ...mockMO, quantity_produced: '10.0000' };
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Mark as done')).toBeTruthy();
  });

  it('shows no action buttons for done orders', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'done';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.queryByText('Confirm')).toBeNull();
    expect(screen.queryByText('Start production')).toBeNull();
    expect(screen.queryByText('Produce')).toBeNull();
    expect(screen.queryByText('Mark as done')).toBeNull();
  });

  it('shows the real fields: produced of planned, BoM reference and the components to consume', () => {
    permSet = new Set(['*']);
    mockOrderState = 'progress';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('0 / 10 pcs')).toBeTruthy();
    expect(screen.getByText('WID-STD')).toBeTruthy();
    expect(screen.getByText('2027-01-15')).toBeTruthy();
    expect(screen.getByText('Leg')).toBeTruthy();
    // No location chosen: the default applies.
    expect(screen.getAllByText('Default').length).toBe(2);
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByText('8')).toBeTruthy();
  });

  it('records production with the quantity the user enters', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'progress';
    render(<ManufacturingOrderDetailPage />);
    fireEvent.click(screen.getByText('Produce'));
    const input = screen.getByLabelText(/Quantity/) as HTMLInputElement;
    expect(input.value).toBe('10');
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.click(screen.getByText('Record'));
    expect(produceMutate).toHaveBeenCalledWith({ id: 'mo-1', quantity: 3 }, expect.anything());
  });

  it('offers Pause and Done on a work order in progress', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'progress';
    render(<ManufacturingOrderDetailPage />);
    fireEvent.mouseDown(screen.getByText(/Work Orders/), { button: 0 });
    expect(screen.getByText('Assembly')).toBeTruthy();
    expect(screen.getByText('Pause')).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByText('Start')).toBeNull();
  });

  it('shows Edit only on draft orders', () => {
    permSet = new Set(allMoPermissions);
    mockOrderState = 'draft';
    const { unmount } = render(<ManufacturingOrderDetailPage />);
    expect(screen.getByText('Edit')).toBeTruthy();
    unmount();
    mockOrderState = 'confirmed';
    render(<ManufacturingOrderDetailPage />);
    expect(screen.queryByText('Edit')).toBeNull();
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

describe('ManufacturingOrderFormPage', () => {
  beforeEach(() => {
    routeParams = {};
    navigate.mockReset();
    createMutateAsync.mockReset();
    permSet = new Set(['*']);
  });

  it('creates the order with the product, its current BoM and the quantity, then opens it', async () => {
    createMutateAsync.mockResolvedValue({ id: 'mo-9', name: 'MO00009' });
    render(<ManufacturingOrderFormPage />);
    expect(screen.getByText('New manufacturing order')).toBeTruthy();
    fireEvent.change(screen.getByTestId('mo-product'), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByLabelText('Quantity to produce'), { target: { value: '5' } });
    await waitFor(() => expect(screen.getByText(/WID-STD/)).toBeTruthy());
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync.mock.calls[0][0]).toMatchObject({ product_id: 'p-1', bom_id: 'bom-1', quantity: 5, priority: 'normal' });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/manufacturing/orders/mo-9', { replace: true }));
  });

  it('sends the chosen components and finished-products locations, and none when left on default', async () => {
    createMutateAsync.mockResolvedValue({ id: 'mo-9', name: 'MO00009' });
    const { unmount } = render(<ManufacturingOrderFormPage />);
    fireEvent.change(screen.getByTestId('mo-product'), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByTestId('mo-src'), { target: { value: 'loc-shelf' } });
    fireEvent.change(screen.getByTestId('mo-dest'), { target: { value: 'loc-fg' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync.mock.calls[0][0]).toMatchObject({ location_src_id: 'loc-shelf', location_dest_id: 'loc-fg' });
    unmount();
    createMutateAsync.mockClear();
    render(<ManufacturingOrderFormPage />);
    fireEvent.change(screen.getByTestId('mo-product'), { target: { value: 'p-1' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync.mock.calls[0][0]).not.toHaveProperty('location_src_id');
    expect(createMutateAsync.mock.calls[0][0]).not.toHaveProperty('location_dest_id');
  });

  it('does not save without a product', async () => {
    render(<ManufacturingOrderFormPage />);
    fireEvent.click(screen.getByText('Save'));
    await Promise.resolve();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('refuses to edit an order that is no longer a draft', () => {
    routeParams = { id: 'mo-1' };
    mockOrderData = { ...mockMO };
    mockOrderState = 'confirmed';
    render(<ManufacturingOrderFormPage />);
    expect(screen.getByText(/Only draft orders can be edited/)).toBeTruthy();
  });
});

describe('BomFormPage', () => {
  beforeEach(() => {
    routeParams = {};
    navigate.mockReset();
    createBomMutateAsync.mockReset();
    mockBom = null;
    permSet = new Set(['*']);
  });

  it('creates a BoM with its components in the API shape', async () => {
    createBomMutateAsync.mockResolvedValue({ id: 'bom-7' });
    render(<BomFormPage />);
    fireEvent.change(screen.getByTestId('bom-product'), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByTestId('components-product-0'), { target: { value: 'p-2' } });
    // The first "Quantity" is the BoM's own; the component's is the last.
    const qtys = screen.getAllByLabelText('Quantity');
    fireEvent.change(qtys[qtys.length - 1], { target: { value: '4' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(createBomMutateAsync).toHaveBeenCalled());
    expect(createBomMutateAsync.mock.calls[0][0]).toMatchObject({
      product_id: 'p-1',
      bom_type: 'normal',
      quantity: 1,
      lines: [{ product_id: 'p-2', quantity: 4, line_type: 'component', sequence: 1 }],
      operations: [],
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/manufacturing/boms/bom-7', { replace: true }));
  });

  it('will not make a product a component of itself', async () => {
    render(<BomFormPage />);
    fireEvent.change(screen.getByTestId('bom-product'), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByTestId('components-product-0'), { target: { value: 'p-1' } });
    fireEvent.click(screen.getByText('Save'));
    await Promise.resolve();
    expect(createBomMutateAsync).not.toHaveBeenCalled();
  });

  it('loads an existing BoM into the form', () => {
    routeParams = { id: 'bom-1' };
    mockBom = {
      id: 'bom-1', product_id: 'p-1', product_name: 'Widget', reference: 'WID-STD', bom_type: 'normal', quantity: '2.0000',
      active: true, notes: null,
      lines: [{ id: 'l1', product_id: 'p-2', product_name: 'Leg', quantity: '4.0000', scrap_rate: '0', line_type: 'component' }],
      operations: [],
    };
    render(<BomFormPage />);
    expect((screen.getByLabelText('Reference') as HTMLInputElement).value).toBe('WID-STD');
    expect((screen.getByTestId('components-product-0') as HTMLInputElement).value).toBe('p-2');
  });
});
