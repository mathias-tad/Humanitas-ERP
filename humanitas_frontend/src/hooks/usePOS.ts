import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /pos/*) ───────────────────────────────────────────────────

// POS Config (terminal/register)
export type TerminalType = 'retail' | 'restaurant' | 'bar' | 'grocery';
export const TERMINAL_TYPE_LABELS: Record<TerminalType, string> = {
  retail: 'Retail', restaurant: 'Restaurant', bar: 'Bar / Café', grocery: 'Grocery',
};
export const TERMINAL_TYPE_ICONS: Record<TerminalType, string> = {
  retail: '🏪', restaurant: '🍽️', bar: '🍸', grocery: '🛒',
};

export interface PosConfig {
  id: string;
  name: string;
  code: string | null;
  terminal_type: TerminalType;
  branch_id: string | null;
  branch_name: string | null;
  company_id: string | null;
  warehouse_id: string | null;
  warehouse_name: string | null;
  is_active: boolean;
  receipt_header: string | null;
  receipt_footer: string | null;
  receipt_logo_url: string | null;
  is_restaurant: boolean;
  allow_discount: boolean;
  max_discount_percent: string;
  allow_price_override: boolean;
  allow_refunds: boolean;
  require_customer: boolean;
  iface_tax_included: boolean;
  receipt_prefix: string;
  receipt_paper_size: '80mm' | '58mm';
  blind_close: boolean;
  payment_method_ids: string[];
  payment_methods: PosPaymentMethod[];
  current_session_id: string | null;
  current_session_state: string | null;
}

export interface PosDenomination {
  id: string;
  currency_code: string;
  label: string;
  value: string;
  is_coin: boolean;
  sort_order: number;
}

export interface DenominationCount {
  label: string;
  value: number;
  count: number;
}

// Payment Method
export interface PosPaymentMethod {
  id: string;
  name: string;
  type: 'cash' | 'card' | 'telebirr' | 'bank_transfer' | 'customer_account' | 'other';
  is_cash_count: boolean;
  is_active: boolean;
  sort_order: number;
}

export const PAYMENT_TYPE_LABELS: Record<PosPaymentMethod['type'], string> = {
  cash: 'Cash',
  card: 'Card',
  telebirr: 'Telebirr',
  bank_transfer: 'Bank Transfer',
  customer_account: 'Customer Account',
  other: 'Other',
};

// POS Category
export interface PosCategory {
  id: string;
  name: string;
  parent_id: string | null;
  color: string | null;
  image_url: string | null;
  sort_order: number;
  product_count: number;
  children?: PosCategory[];
}

// Session
export type SessionState = 'opening' | 'opened' | 'closing' | 'closed';

export interface PosSession {
  id: string;
  config_id: string;
  config_name: string;
  user_id: string;
  user_name: string;
  state: SessionState;
  opening_balance: string;
  closing_balance: string | null;
  expected_balance: string | null;
  difference: string | null;
  opening_notes: string | null;
  closing_notes: string | null;
  opened_at: string;
  closed_at: string | null;
  order_count: number;
  total_revenue: string;
  cash_moves?: PosCashMove[];
}

// Order
export type OrderState = 'draft' | 'paid' | 'done' | 'invoiced' | 'refunded' | 'cancelled';
export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dine_in: 'Dine In',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
};

export interface PosOrder {
  id: string;
  name: string;
  session_id: string;
  config_id: string;
  config_name: string;
  user_id: string;
  user_name: string;
  customer_id: string | null;
  customer_name: string | null;
  state: OrderState;
  order_type: OrderType;
  table_id: string | null;
  table_name: string | null;
  amount_total: string;
  amount_tax: string;
  amount_untaxed: string;
  amount_discount: string;
  amount_paid: string;
  amount_return: string;
  is_refund: boolean;
  refund_reason: string | null;
  original_order_id: string | null;
  notes: string | null;
  date_order: string;
  transaction_type: string | null;
  // EIMS fields (rule 28)
  irn: string | null;
  qr_code: string | null;
  eims_status: string | null;
  invoice_status: string | null;
  stock_status: string | null;
  invoice_error: string | null;
  stock_error: string | null;
  lines: PosOrderLine[];
  payments: PosPayment[];
}

export interface PosOrderLine {
  id?: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  discount_amount: string;
  tax_code: string | null;
  tax_amount: string;
  excise_rate: string;
  excise_amount: string;
  line_total: string;
  note: string | null;
}

export interface PosPayment {
  id?: string;
  payment_method_id: string;
  payment_method_name: string;
  amount: string;
  is_change: boolean;
}

export interface PosCashMove {
  id: string;
  user_id: string;
  user_name: string;
  type: 'in' | 'out';
  amount: string;
  reason: string | null;
  created_at: string;
}

// Floors & Tables (hospitality)
export type TableState = 'available' | 'occupied' | 'reserved';

export interface PosFloor {
  id: string;
  config_id: string;
  name: string;
  background_color: string;
  sort_order: number;
  is_active: boolean;
  tables: PosTable[];
}

export interface PosTable {
  id: string;
  floor_id: string;
  name: string;
  seats: number;
  shape: 'square' | 'round';
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  color: string;
  active_order_id: string | null;
  state: TableState;
}

// Reports
export interface SalesSummary {
  total_orders: number;
  total_revenue: string;
  total_tax: string;
  total_discount: string;
  total_refunds: string;
  net_revenue: string;
  avg_order_value: string;
  by_payment_method: { name: string; type: string; amount: string; count: number }[];
  by_cashier: { user_id: string; name: string; amount: string; count: number }[];
  by_register: { config_id: string; name: string; amount: string; count: number }[];
}

export interface ZReport {
  id: string;
  session_id: string;
  config_name: string;
  user_name: string;
  opened_at: string;
  closed_at: string;
  opening_balance: string;
  total_sales: string;
  total_refunds: string;
  total_cash_in: string;
  total_cash_out: string;
  expected_balance: string;
  closing_balance: string;
  difference: string;
  order_count: number;
  by_payment_method: { name: string; amount: string }[];
}

export interface TopProduct {
  product_id: string;
  product_name: string;
  sku: string | null;
  category_name: string | null;
  quantity_sold: string;
  revenue: string;
}

export interface DiscountAudit {
  id: string;
  order_name: string;
  user_name: string;
  product_name: string | null;
  discount_percent: string;
  discount_amount: string;
  date: string;
  type: 'discount' | 'void' | 'refund';
}

export interface HourlySales {
  hour: number;
  order_count: number;
  revenue: string;
}

// ── Input types ─────────────────────────────────────────────────────────────

export interface PosConfigInput {
  name: string;
  code?: string;
  terminal_type?: TerminalType;
  warehouse_id?: string;
  is_restaurant?: boolean;
  receipt_header?: string;
  receipt_footer?: string;
  receipt_logo_url?: string;
  allow_discount?: boolean;
  max_discount_percent?: number;
  allow_price_override?: boolean;
  allow_refunds?: boolean;
  require_customer?: boolean;
  iface_tax_included?: boolean;
  receipt_prefix?: string;
  receipt_paper_size?: '80mm' | '58mm';
  blind_close?: boolean;
  payment_method_ids?: string[];
  company_id?: string;
  branch_id?: string;
}

export interface PaymentMethodInput {
  name: string;
  type: PosPaymentMethod['type'];
  is_cash_count?: boolean;
  sort_order?: number;
  company_id?: string;
  branch_id?: string;
}

export interface PosCategoryInput {
  name: string;
  parent_id?: string;
  color?: string;
  image_url?: string;
  sort_order?: number;
  company_id?: string;
  branch_id?: string;
}

export interface OpenSessionInput {
  config_id: string;
  opening_balance?: number;
  opening_notes?: string;
  opening_denominations?: DenominationCount[];
}

export interface CashMoveInput {
  amount: number;
  reason?: string;
}

export interface CloseSessionInput {
  closing_balance: number;
  closing_notes?: string;
  closing_denominations?: DenominationCount[];
}

export interface OrderLineInput {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  discount_percent?: number;
  tax_code?: string;
  note?: string;
  sku?: string;
  // EIMS snapshot (rule 28): copied from product at time of sale
  item_code?: string;
  invoice_description?: string;
  uom_mor_code?: string;
  harmonization_code?: string;
}

export interface CreateOrderInput {
  session_id: string;
  customer_id?: string;
  order_type?: OrderType;
  transaction_type?: string;
  table_id?: string;
  lines: OrderLineInput[];
  notes?: string;
}

export interface PayOrderInput {
  payments: { payment_method_id: string; amount: number }[];
  /** Optional: the customer's mobile, to text them the invoice and receipt once MoR registers them. */
  customer_phone?: string;
}

export interface RefundOrderInput {
  reason: string;
}

export interface OrderFilters {
  session_id?: string;
  config_id?: string;
  state?: OrderState;
  q?: string;
  from?: string;
  to?: string;
}

export interface SessionFilters {
  config_id?: string;
  state?: SessionState;
  from?: string;
  to?: string;
}

export interface ReportFilters {
  [key: string]: string | undefined;
  from?: string;
  to?: string;
  config_id?: string;
}

// ── Query keys ──────────────────────────────────────────────────────────────

export const posKeys = {
  all: ['pos'] as const,
  configs: () => ['pos', 'configs', ...scopeKey()] as const,
  config: (id: string) => ['pos', 'configs', ...scopeKey(), id] as const,
  paymentMethods: () => ['pos', 'payment-methods', ...scopeKey()] as const,
  categories: () => ['pos', 'categories', ...scopeKey()] as const,
  sessions: (filters?: SessionFilters) => ['pos', 'sessions', ...scopeKey(), filters] as const,
  currentSession: () => ['pos', 'sessions', 'current', ...scopeKey()] as const,
  session: (id: string) => ['pos', 'sessions', ...scopeKey(), id] as const,
  orders: (filters?: OrderFilters) => ['pos', 'orders', ...scopeKey(), filters] as const,
  order: (id: string) => ['pos', 'orders', ...scopeKey(), id] as const,
  floors: (configId?: string) => ['pos', 'floors', ...scopeKey(), configId] as const,
  salesSummary: (filters?: ReportFilters) => ['pos', 'reports', 'sales-summary', ...scopeKey(), filters] as const,
  zReports: (filters?: ReportFilters) => ['pos', 'reports', 'z-reports', ...scopeKey(), filters] as const,
  topProducts: (filters?: ReportFilters) => ['pos', 'reports', 'top-products', ...scopeKey(), filters] as const,
  discountAudit: (filters?: ReportFilters) => ['pos', 'reports', 'discount-audit', ...scopeKey(), filters] as const,
  hourlySales: (filters?: ReportFilters) => ['pos', 'reports', 'hourly-sales', ...scopeKey(), filters] as const,
};

// ── Config ──────────────────────────────────────────────────────────────────

export function usePosConfigs() {
  return useQuery({
    queryKey: posKeys.configs(),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/pos/configs`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS configs');
      return res.json() as Promise<PosConfig[]>;
    },
  });
}

export function usePosConfig(id: string | undefined) {
  return useQuery({
    queryKey: id ? posKeys.config(id) : ['pos', 'configs', 'skip'],
    queryFn: async () => {
      if (!id) throw new Error('No config ID');
      const res = await fetch(`${API_BASE_URL}/pos/configs/${id}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS config');
      return res.json() as Promise<PosConfig>;
    },
    enabled: !!id,
  });
}

export function useSavePosConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: PosConfigInput }) => {
      const url = id ? `${API_BASE_URL}/pos/configs/${id}` : `${API_BASE_URL}/pos/configs`;
      const res = await fetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to save POS config');
      return res.json() as Promise<PosConfig>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.configs() });
    },
  });
}

export function useDeletePosConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/configs/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete POS config');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.configs() });
    },
  });
}

// ── Payment Methods ─────────────────────────────────────────────────────────

export function usePosPaymentMethods() {
  return useQuery({
    queryKey: posKeys.paymentMethods(),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/pos/payment-methods`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch payment methods');
      return res.json() as Promise<PosPaymentMethod[]>;
    },
  });
}

export function useSavePaymentMethod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: PaymentMethodInput }) => {
      const url = id ? `${API_BASE_URL}/pos/payment-methods/${id}` : `${API_BASE_URL}/pos/payment-methods`;
      const res = await fetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to save payment method');
      return res.json() as Promise<PosPaymentMethod>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.paymentMethods() });
    },
  });
}

export function useDeletePaymentMethod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/payment-methods/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete payment method');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.paymentMethods() });
    },
  });
}

// ── Categories ──────────────────────────────────────────────────────────────

export function usePosCategories() {
  return useQuery({
    queryKey: posKeys.categories(),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/pos/categories`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS categories');
      return res.json() as Promise<PosCategory[]>;
    },
  });
}

export function useSavePosCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: PosCategoryInput }) => {
      const url = id ? `${API_BASE_URL}/pos/categories/${id}` : `${API_BASE_URL}/pos/categories`;
      const res = await fetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to save POS category');
      return res.json() as Promise<PosCategory>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.categories() });
    },
  });
}

export function useDeletePosCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/categories/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete POS category');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.categories() });
    },
  });
}

// ── Sessions ────────────────────────────────────────────────────────────────

export function usePosSessions(filters?: SessionFilters) {
  return useInfiniteList<PosSession>(posKeys.sessions(filters), async (page, limit) => {
    const qs = toQueryString({ ...filters, page, limit });
    const res = await fetch(`${API_BASE_URL}/pos/sessions${qs}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to fetch POS sessions');
    const json = await res.json();
    return { data: json.sessions ?? json.data ?? [], meta: json.meta };
  });
}

export function useCurrentSession() {
  return useQuery({
    queryKey: posKeys.currentSession(),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/pos/sessions/current`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) {
        if (res.status === 404) return null; // No active session
        throw new Error('Failed to fetch current session');
      }
      return res.json() as Promise<PosSession | null>;
    },
  });
}

export function usePosSession(id: string | undefined) {
  return useQuery({
    queryKey: id ? posKeys.session(id) : ['pos', 'sessions', 'skip'],
    queryFn: async () => {
      if (!id) throw new Error('No session ID');
      const res = await fetch(`${API_BASE_URL}/pos/sessions/${id}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS session');
      return res.json() as Promise<PosSession>;
    },
    enabled: !!id,
  });
}

export function useOpenSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: OpenSessionInput) => {
      const res = await fetch(`${API_BASE_URL}/pos/sessions`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to open session');
      return res.json() as Promise<PosSession>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.sessions() });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useCashIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sessionId, data }: { sessionId: string; data: CashMoveInput }) => {
      const res = await fetch(`${API_BASE_URL}/pos/sessions/${sessionId}/cash-in`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to record cash in');
      return res.json() as Promise<PosCashMove>;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: posKeys.session(variables.sessionId) });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useCashOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sessionId, data }: { sessionId: string; data: CashMoveInput }) => {
      const res = await fetch(`${API_BASE_URL}/pos/sessions/${sessionId}/cash-out`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to record cash out');
      return res.json() as Promise<PosCashMove>;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: posKeys.session(variables.sessionId) });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useCloseSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sessionId, data }: { sessionId: string; data: CloseSessionInput }) => {
      const res = await fetch(`${API_BASE_URL}/pos/sessions/${sessionId}/close`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to close session');
      return res.json() as Promise<PosSession>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.sessions() });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

// ── Orders ──────────────────────────────────────────────────────────────────

export function usePosOrders(filters?: OrderFilters) {
  return useInfiniteList<PosOrder>(posKeys.orders(filters), async (page, limit) => {
    const qs = toQueryString({ ...filters, page, limit });
    const res = await fetch(`${API_BASE_URL}/pos/orders${qs}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to fetch POS orders');
    const json = await res.json();
    return { data: json.orders ?? json.data ?? [], meta: json.meta };
  });
}

export function usePosOrder(id: string | undefined) {
  return useQuery({
    queryKey: id ? posKeys.order(id) : ['pos', 'orders', 'skip'],
    queryFn: async () => {
      if (!id) throw new Error('No order ID');
      const res = await fetch(`${API_BASE_URL}/pos/orders/${id}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS order');
      return res.json() as Promise<PosOrder>;
    },
    enabled: !!id,
  });
}

export function useCreatePosOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: CreateOrderInput) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to create POS order');
      return res.json() as Promise<PosOrder>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useUpdatePosOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<CreateOrderInput> }) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update POS order');
      return res.json() as Promise<PosOrder>;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: posKeys.order(variables.id) });
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
    },
  });
}

export function usePayPosOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, data }: { orderId: string; data: PayOrderInput }) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders/${orderId}/pay`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body?.message === 'string' ? body.message : 'Failed to pay order');
      }
      return res.json() as Promise<PosOrder>;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: posKeys.order(variables.orderId) });
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useRefundPosOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, data }: { orderId: string; data: RefundOrderInput }) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders/${orderId}/refund`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to refund order');
      return res.json() as Promise<PosOrder>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
      queryClient.invalidateQueries({ queryKey: posKeys.currentSession() });
    },
  });
}

export function useDeletePosOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete POS order');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
    },
  });
}

export function useRetryPosBridges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/orders/${orderId}/retry-bridges`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to retry bridges');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.orders() });
    },
  });
}

// ── Floors & Tables ─────────────────────────────────────────────────────────

export function usePosFloors(configId?: string) {
  return useQuery({
    queryKey: posKeys.floors(configId),
    queryFn: async () => {
      const qs = configId ? `?config_id=${configId}` : '';
      const res = await fetch(`${API_BASE_URL}/pos/floors${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch POS floors');
      return res.json() as Promise<PosFloor[]>;
    },
  });
}

export function useSavePosFloor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: Partial<PosFloor> }) => {
      const url = id ? `${API_BASE_URL}/pos/floors/${id}` : `${API_BASE_URL}/pos/floors`;
      const res = await fetch(url, {
        method: id ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to save POS floor');
      return res.json() as Promise<PosFloor>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.floors() });
    },
  });
}

export function useDeletePosFloor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/pos/floors/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete POS floor');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.floors() });
    },
  });
}

export function useUpdatePosTable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<PosTable> }) => {
      const res = await fetch(`${API_BASE_URL}/pos/tables/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update POS table');
      return res.json() as Promise<PosTable>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: posKeys.floors() });
    },
  });
}

// ── Reports ─────────────────────────────────────────────────────────────────

export function useSalesSummary(filters?: ReportFilters) {
  return useQuery({
    queryKey: posKeys.salesSummary(filters),
    queryFn: async () => {
      const qs = toQueryString(filters ?? {});
      const res = await fetch(`${API_BASE_URL}/pos/reports/sales-summary${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch sales summary');
      return res.json() as Promise<SalesSummary>;
    },
  });
}

export function useZReports(filters?: ReportFilters) {
  return useInfiniteList<ZReport>(posKeys.zReports(filters), async (page, limit) => {
    const qs = toQueryString({ ...filters, page, limit });
    const res = await fetch(`${API_BASE_URL}/pos/reports/z-reports${qs}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to fetch Z reports');
    return res.json();
  });
}

export function useTopProducts(filters?: ReportFilters) {
  return useQuery({
    queryKey: posKeys.topProducts(filters),
    queryFn: async () => {
      const qs = toQueryString(filters ?? {});
      const res = await fetch(`${API_BASE_URL}/pos/reports/top-products${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch top products');
      return res.json() as Promise<TopProduct[]>;
    },
  });
}

export function useDiscountAudit(filters?: ReportFilters) {
  return useQuery({
    queryKey: posKeys.discountAudit(filters),
    queryFn: async () => {
      const qs = toQueryString(filters ?? {});
      const res = await fetch(`${API_BASE_URL}/pos/reports/discount-audit${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch discount audit');
      return res.json() as Promise<DiscountAudit[]>;
    },
  });
}

export function useHourlySales(filters?: ReportFilters) {
  return useQuery({
    queryKey: posKeys.hourlySales(filters),
    queryFn: async () => {
      const qs = toQueryString(filters ?? {});
      const res = await fetch(`${API_BASE_URL}/pos/reports/hourly-sales${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch hourly sales');
      return res.json() as Promise<HourlySales[]>;
    },
  });
}

// ── Denominations ──────────────────────────────────────────────────────────

export function usePosDenominations(currencyCode?: string) {
  return useQuery({
    queryKey: ['pos', 'denominations', ...scopeKey(), currencyCode],
    queryFn: async () => {
      const qs = currencyCode ? toQueryString({ currency_code: currencyCode }) : '';
      const res = await fetch(`${API_BASE_URL}/pos/denominations${qs}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch denominations');
      return res.json() as Promise<PosDenomination[]>;
    },
  });
}

// ── CSV Export ──────────────────────────────────────────────────────────────

async function downloadPosCsv(path: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadPosSalesCsv(filters: ReportFilters) {
  return downloadPosCsv(`/pos/reports/export.csv${toQueryString(filters)}`, 'pos-sales.csv');
}

export function downloadPosZReportsCsv(filters: ReportFilters) {
  return downloadPosCsv(`/pos/reports/z-reports/export.csv${toQueryString(filters)}`, 'pos-z-reports.csv');
}
