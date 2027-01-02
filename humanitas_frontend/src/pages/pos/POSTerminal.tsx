import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, CircleDollarSign, CreditCard, FileText, Grid3x3, HandCoins,
  Keyboard, Minus, Package, Pause, Play, Plus, Printer,
  RefreshCw, Search, ShoppingCart, Smartphone, Star, Store, Trash2,
  UtensilsCrossed, User, Users, X, ScanLine, Maximize2, Minimize2, Calculator,
  KeyRound,
} from 'lucide-react';
import { BarcodeScanDialog } from '@/components/platform/BarcodeScanDialog';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { useShortcuts, shortcutHint } from '@/lib/shortcuts';
import { lookupProduct, useInfiniteProducts, useCreateProduct, type Product, type ProductInput } from '@/hooks/useProducts';
import { type Contact } from '@/hooks/useContacts';
import { CustomerField } from '@/components/invoicing/CustomerField';
import PosReceipt from '@/components/pos/PosReceipt';
import { PinPadDialog } from '@/components/pos/PinPadDialog';
import { GatewayPaymentPanel } from '@/components/pos/GatewayPaymentPanel';
import { useCompanySettings } from '@/hooks/useSettings';
import { MorQr } from '@/components/invoicing/MorQr';
import { MorPendingDialog } from '@/components/pos/MorPendingDialog';
import { printReceiptNode } from '@/components/pos/posReceiptData';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { EIMS_TAX_CODES, type EimsTaxCode } from '@/hooks/useProducts';
import {
  TRANSACTION_TYPE_LABELS, BUYER_REQUIREMENTS, useRegisterPayment,
  type TransactionType, type InvoiceRow,
} from '@/hooks/useInvoicing';
import {
  ORDER_TYPE_LABELS, TERMINAL_TYPE_LABELS, TERMINAL_TYPE_ICONS,
  useCurrentSession, useOpenSession, usePosCategories, usePosConfigs, usePosConfig,
  usePayPosOrder, useCreatePosOrder, usePosFloors, useMarkReceiptPrinted, useMorPendingOrders, usePosOrderPoll, useSwitchPosUser, usePosCashiers, useSetPosPin,
  type OrderType, type PosConfig, type PosFloor, type PosTable,
  type TerminalType, type OrderLineInput, type GatewayTransaction,
} from '@/hooks/usePOS';

// ── Cart line and totals ────────────────────────────────────────────────────

interface CartLine {
  key: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_code: EimsTaxCode | null;
  tax_rate: number;
  excise_rate: number;
  note: string | null;
  // EIMS snapshot fields (rule 28: snapshot at time of sale)
  item_code: string;
  invoice_description: string | null;
  uom_mor_code: string | null;
  harmonization_code: string | null;
}

interface CartTotals {
  subtotal: number; discount: number; excise: number;
  vat: number; tot: number; tax: number;
  total: number;
}

type NumpadMode = 'qty' | 'discount' | 'price' | 'weight';

let lineSeq = 0;
const newKey = () => `cart-${++lineSeq}`;

/** Banker's rounding (half to even) — MoR rejects half-up (error 7012). */
function bankersRound(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const shifted = val * factor;
  const floored = Math.floor(shifted);
  const frac = shifted - floored;
  if (Math.abs(frac - 0.5) < 1e-10) {
    return (floored % 2 === 0 ? floored : floored + 1) / factor;
  }
  return Math.round(shifted) / factor;
}

/**
 * MoR tax order: excise → discount → VAT (only on VAT15) or TOT.
 * Excise is computed before the discount; VAT is on (gross + excise − discount).
 */
function computeLineTotals(line: CartLine) {
  const gross = bankersRound(line.quantity * line.unit_price);
  const excise = bankersRound(gross * line.excise_rate / 100);
  const grossPlusExcise = gross + excise;
  const lineDiscount = bankersRound(grossPlusExcise * line.discount_percent / 100);
  const taxable = grossPlusExcise - lineDiscount;

  let vat = 0, tot = 0;
  if (line.tax_code === 'VAT15') {
    vat = bankersRound(taxable * 15 / 100);
  } else if (line.tax_code === 'TOT2') {
    tot = bankersRound(taxable * 2 / 100);
  } else if (line.tax_code === 'TOT10') {
    tot = bankersRound(taxable * 10 / 100);
  }
  // VAT0 and VATEX: no tax

  const lineTotal = taxable + vat + tot;
  return { gross, excise, lineDiscount, taxable, vat, tot, lineTotal };
}

function computeTotals(lines: CartLine[]): CartTotals {
  let subtotal = 0, discount = 0, excise = 0, vat = 0, tot = 0;
  for (const line of lines) {
    const t = computeLineTotals(line);
    subtotal += t.gross;
    discount += t.lineDiscount;
    excise += t.excise;
    vat += t.vat;
    tot += t.tot;
  }
  const tax = vat + tot;
  const total = subtotal + excise - discount + tax;
  return { subtotal, discount, excise, vat, tot, tax, total };
}

function money(val: number): string { return val.toFixed(2); }

// ── Held order (park/recall) ────────────────────────────────────────────────

interface HeldOrder {
  id: string;
  label: string;
  lines: CartLine[];
  customerId: string | null;
  customerLabel: string | null;
  orderType: OrderType;
  transactionType: TransactionType;
  tableId: string | null;
  tableName: string | null;
  heldAt: number;
}

// ── Terminal colours (from the theme) ──────────────────────────────────────────

// Every terminal type takes the client's brand colours from the theme (src/index.css); none are fixed here.
const BRAND_TERMINAL = { accent: 'bg-primary', fg: 'text-primary-foreground', bg: 'bg-accent', payBtn: 'bg-primary hover:bg-primary-hover text-primary-foreground' };
const TERMINAL_THEMES: Record<TerminalType, { accent: string; fg: string; bg: string; payBtn: string }> = {
  retail: BRAND_TERMINAL,
  restaurant: BRAND_TERMINAL,
  bar: BRAND_TERMINAL,
  grocery: BRAND_TERMINAL,
};

const PAYMENT_METHOD_ICONS: Record<string, typeof CreditCard> = {
  cash: HandCoins, card: CreditCard, telebirr: Smartphone,
  bank_transfer: CircleDollarSign, customer_account: User, other: CircleDollarSign,
};

// ── Quick denomination buttons per currency ─────────────────────────────────

const QUICK_CASH = [10, 20, 50, 100, 200, 500, 1000];

// ── Main component ──────────────────────────────────────────────────────────

/** A mobile number the server will take: 09/07…, 2519…, +2519… or another +country number. */
export function phoneLooksValid(raw: string): boolean {
  const s = raw.trim().replace(/[\s\-().]/g, '').replace(/^00/, '+');
  return /^0[79]\d{8}$/.test(s) || /^[79]\d{8}$/.test(s) || /^(\+)?251[79]\d{8}$/.test(s) || (/^\+\d{8,15}$/.test(s) && !s.startsWith('+251'));
}

export default function POSTerminal() {
  const navigate = useNavigate();
  const { hasPermission, user } = useAuth();
  const session = useCurrentSession();
  const configQuery = usePosConfig(session.data?.config_id);
  const openSessionMut = useOpenSession();
  const createOrder = useCreatePosOrder();
  const payOrder = usePayPosOrder();
  const categories = usePosCategories();
  const configs = usePosConfigs();
  const createProduct = useCreateProduct();
  const registerPayment = useRegisterPayment();

  // Determine terminal type from session config
  const config: PosConfig | null = configQuery.data ?? null;
  const terminalType: TerminalType = config?.terminal_type ?? 'retail';
  const theme = TERMINAL_THEMES[terminalType];
  const isRestaurant = terminalType === 'restaurant' || config?.is_restaurant;
  const isBar = terminalType === 'bar';
  const isGrocery = terminalType === 'grocery';

  // Floors for restaurant mode
  const floors = usePosFloors(isRestaurant ? config?.id : undefined);

  // ── State ───────────────────────────────────────────────────────────────

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState<number>(-1);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerLabel, setCustomerLabel] = useState<string | null>(null);
  const [orderType, setOrderType] = useState<OrderType>(isRestaurant ? 'dine_in' : 'takeaway');
  const [transactionType, setTransactionType] = useState<TransactionType>('B2C');
  const [orderNotes, setOrderNotes] = useState('');
  // Optional: texts the customer the invoice and receipt once MoR registers them (Settings -> SMS).
  const [customerPhone, setCustomerPhone] = useState('');
  const [numpadMode, setNumpadMode] = useState<NumpadMode>('qty');
  const [numpadBuffer, setNumpadBuffer] = useState('');
  // The keypad folds away so the order lines stay visible; open by default only on tall screens, and the
  // cashier's choice is remembered on this device.
  const [keypadOpen, setKeypadOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pos_keypad_open');
      if (saved !== null) return saved === '1';
    } catch { /* storage not available */ }
    return typeof window !== 'undefined' && window.innerHeight >= 900;
  });
  const toggleKeypad = () => setKeypadOpen((v) => {
    try { localStorage.setItem('pos_keypad_open', v ? '0' : '1'); } catch { /* storage not available */ }
    return !v;
  });
  const cartListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedLineIdx < 0) return;
    cartListRef.current?.querySelector(`[data-cart-line="${selectedLineIdx}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedLineIdx, cart.length]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  const searchRef = useRef<HTMLInputElement>(null);

  // Session dialog
  const [openSessionDialog, setOpenSessionDialog] = useState(false);
  const [sessionConfigId, setSessionConfigId] = useState('');
  const [sessionOpeningBalance, setSessionOpeningBalance] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');

  // Payment
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, number>>({});
  const [activePaymentMethod, setActivePaymentMethod] = useState<string | null>(null);
  const [gatewayTx, setGatewayTx] = useState<GatewayTransaction | null>(null);

  // Receipt
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState<{
    id: string; name: string; total: number; change: number;
    /** False while MoR has not registered the sale: the final receipt waits for the IRN. */
    receipt_ready: boolean; mor_label: string | null; copy: boolean;
    transactionType: TransactionType; vat: number; excise: number;
    irn: string | null; qr_code: string | null;
    invoice_status?: string; stock_status?: string;
    invoice_error?: string | null; stock_error?: string | null;
    lines: { product_name: string; quantity: number; unit_price: number; subtotal: number }[];
    payments: { method: string; amount: number }[];
    date: string;
  } | null>(null);

  // Customer picker
  const [customerOpen, setCustomerOpen] = useState(false);

  // Settle open invoices
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleInvoices, setSettleInvoices] = useState<InvoiceRow[]>([]);
  const [settleLoading, setSettleLoading] = useState(false);
  const [settleInvoice, setSettleInvoice] = useState<InvoiceRow | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<string | null>(null);

  // Receipt printing
  const receiptRef = useRef<HTMLDivElement>(null);
  const [printNonce, setPrintNonce] = useState(0);
  const [morPendingOpen, setMorPendingOpen] = useState(false);
  const markPrinted = useMarkReceiptPrinted();
  const companySettings = useCompanySettings();

  // Held orders
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [heldDrawerOpen, setHeldDrawerOpen] = useState(false);

  // Restaurant: selected table
  const [selectedTable, setSelectedTable] = useState<PosTable | null>(null);
  const [floorView, setFloorView] = useState(isRestaurant);

  // Keyboard shortcuts help
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);

  // Quick-create product
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateName, setQuickCreateName] = useState('');
  const [quickCreatePrice, setQuickCreatePrice] = useState('');
  const [quickCreateBarcode, setQuickCreateBarcode] = useState('');

  // User switching (PIN pad)
  const [pinPadOpen, setPinPadOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const switchUserMut = useSwitchPosUser();
  const setPinMut = useSetPosPin();
  const [myPinOpen, setMyPinOpen] = useState(false);
  const [myPinError, setMyPinError] = useState<string | null>(null);
  const cashiersQ = usePosCashiers(pinPadOpen);

  // ── Effects ─────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!session.isLoading && !session.data) setOpenSessionDialog(true);
  }, [session.isLoading, session.data]);

  // Auto-focus search when terminal loads
  useEffect(() => {
    if (session.data && !floorView) searchRef.current?.focus();
  }, [session.data, floorView]);

  // ── Products ────────────────────────────────────────────────────────────

  const productsQuery = useInfiniteProducts({
    kind: 'sellable',
    pos: 'available',
    category_id: categoryFilter ?? undefined,
    q: productSearch || undefined,
  });

  const totals = useMemo(() => computeTotals(cart), [cart]);

  // ── Cart functions ──────────────────────────────────────────────────────

  const addToCart = useCallback((product: Product, qty = 1) => {
    setCart(prev => {
      const idx = prev.findIndex(l => l.product_id === product.id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + qty };
        setSelectedLineIdx(idx);
        return updated;
      }
      const taxRate = product.tax_code ? (EIMS_TAX_CODES[product.tax_code] ?? 0) : 0;
      const newLine: CartLine = {
        key: newKey(), product_id: product.id, product_name: product.name,
        sku: product.sku, quantity: qty,
        unit_price: parseFloat(product.sales_price),
        discount_percent: 0, tax_code: product.tax_code,
        tax_rate: taxRate, excise_rate: parseFloat(product.effective_excise_rate ?? '0'),
        note: null,
        // EIMS snapshot (rule 28): copy from product at time of sale
        item_code: product.item_code,
        invoice_description: product.invoice_description,
        uom_mor_code: product.uom_mor_code,
        harmonization_code: product.harmonization_code,
      };
      setSelectedLineIdx(prev.length);
      return [...prev, newLine];
    });
  }, []);

  function removeLine(idx: number) {
    setCart(c => c.filter((_, i) => i !== idx));
    setSelectedLineIdx(-1);
  }

  function adjustQty(idx: number, delta: number) {
    setCart(c => c.map((l, i) => i !== idx ? l : { ...l, quantity: Math.max(0.001, l.quantity + delta) }));
  }

  function newOrder() {
    setCart([]); setSelectedLineIdx(-1);
    setCustomerId(null); setCustomerLabel(null);
    setTransactionType('B2C');
    setOrderNotes(''); setNumpadBuffer(''); setCustomerPhone('');
    setSelectedTable(null); setGatewayTx(null);
    if (isRestaurant) setFloorView(true);
  }

  function holdOrder() {
    if (cart.length === 0) { toast.info('Nothing to hold'); return; }
    const held: HeldOrder = {
      id: `held-${Date.now()}`,
      label: customerLabel || selectedTable?.name || `Order ${heldOrders.length + 1}`,
      lines: [...cart], customerId, customerLabel, orderType, transactionType,
      tableId: selectedTable?.id ?? null, tableName: selectedTable?.name ?? null,
      heldAt: Date.now(),
    };
    setHeldOrders(prev => [...prev, held]);
    newOrder();
    toast.success(`Order held: ${held.label}`);
  }

  function recallOrder(held: HeldOrder) {
    if (cart.length > 0) holdOrder();
    setCart(held.lines);
    setCustomerId(held.customerId); setCustomerLabel(held.customerLabel);
    setOrderType(held.orderType); setTransactionType(held.transactionType);
    if (held.tableId) setSelectedTable({ id: held.tableId, name: held.tableName } as PosTable);
    setHeldOrders(prev => prev.filter(h => h.id !== held.id));
    setHeldDrawerOpen(false);
    setFloorView(false);
    toast.info(`Recalled: ${held.label}`);
  }

  // Numpad apply
  function applyNumpad() {
    if (selectedLineIdx < 0 || !numpadBuffer) return;
    const val = parseFloat(numpadBuffer);
    if (isNaN(val)) { toast.error('Invalid number'); return; }
    const line = cart[selectedLineIdx];
    if (!line) return;

    if (numpadMode === 'qty' || numpadMode === 'weight') {
      setCart(c => c.map((l, i) => i === selectedLineIdx ? { ...l, quantity: val } : l));
    } else if (numpadMode === 'discount') {
      const maxDisc = config ? parseFloat(config.max_discount_percent) : 100;
      if (val > maxDisc && !hasPermission('approve_pos_discounts')) {
        toast.error(`Discount ${val}% exceeds max ${maxDisc}% — manager approval needed`);
        return;
      }
      setCart(c => c.map((l, i) => i === selectedLineIdx ? { ...l, discount_percent: val } : l));
    } else if (numpadMode === 'price') {
      if (!hasPermission('approve_pos_price_overrides')) {
        toast.error('Price override permission required');
        return;
      }
      setCart(c => c.map((l, i) => i === selectedLineIdx ? { ...l, unit_price: val } : l));
    }
    setNumpadBuffer('');
  }

  function pushDigit(d: string) { setNumpadBuffer(b => b + d); }
  function backspace() { setNumpadBuffer(b => b.slice(0, -1)); }

  function cycleOrderType() {
    const types: OrderType[] = isRestaurant ? ['dine_in', 'takeaway', 'delivery'] : ['takeaway', 'dine_in', 'delivery'];
    setOrderType(types[(types.indexOf(orderType) + 1) % types.length]);
  }

  // ── Customer ────────────────────────────────────────────────────────────

  function handleCustomerChange(id: string | null, record?: Contact) {
    setCustomerId(id);
    setCustomerLabel(record?.name ?? null);
    setCustomerOpen(false);
    if (!id) {
      setTransactionType('B2C');
      toast.info('Customer cleared — selling to Guest (B2C)');
      return;
    }
    if (record?.tin && /^\d{10}$/.test(record.tin.replace(/[\s-]/g, ''))) {
      setTransactionType('B2B');
      toast.success(`Customer: ${record.name} (B2B — TIN ${record.tin})`);
    } else {
      toast.success(`Customer: ${record?.name ?? 'Selected'}`);
    }
  }

  function clearCustomer() {
    handleCustomerChange(null);
  }

  // ── Settle open invoices ──────────────────────────────────────────────

  const POS_TO_INVOICING_MODE: Record<string, string> = {
    cash: 'CASH', card: 'Card', telebirr: 'Telebirr',
    bank_transfer: 'Local Bank Transfer', customer_account: 'Store Credit', other: 'CASH',
  };

  async function openSettleDialog() {
    if (!customerId) { toast.error('Select a customer first'); return; }
    if (!hasPermission('register_invoice_payments')) { toast.error('No permission to register invoice payments'); return; }
    setSettleOpen(true);
    setSettleLoading(true);
    setSettleInvoice(null);
    setSettleInvoices([]);
    try {
      const res = await api.get<{ data: InvoiceRow[] }>(`/invoicing/invoices?filter=to_pay&customer_id=${customerId}&limit=50`);
      setSettleInvoices(res.data);
    } catch (e) {
      toast.error(`Failed to load invoices: ${errorMessage(e)}`);
    } finally {
      setSettleLoading(false);
    }
  }

  function selectSettleInvoice(inv: InvoiceRow) {
    setSettleInvoice(inv);
    setSettleAmount(String(Number(inv.amount_residual)));
    const cashMethod = config?.payment_methods.find(m => m.type === 'cash');
    setSettleMethod(cashMethod?.id ?? null);
  }

  async function settlePayment() {
    if (!settleInvoice || !settleMethod) return;
    const amt = parseFloat(settleAmount);
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return; }
    const method = config?.payment_methods.find(m => m.id === settleMethod);
    const invoicingMode = POS_TO_INVOICING_MODE[method?.type ?? 'cash'] ?? 'CASH';
    try {
      await registerPayment.mutateAsync({
        id: settleInvoice.id,
        input: { amount: amt, payment_mode: invoicingMode, memo: `Collected at POS register${session.data?.config_name ? ` (${session.data.config_name})` : ''}` },
      });
      toast.success(`Payment of ${amt.toFixed(2)} ETB registered on ${settleInvoice.name}`);
      setSettleInvoice(null);
      openSettleDialog();
    } catch (e) {
      toast.error(`Payment failed: ${errorMessage(e)}`);
    }
  }

  // ── Receipt printing ───────────────────────────────────────────────────

  // While MoR has not registered the last sale, ask for it every 5 seconds; the IRN, MoR's QR and
  // the Print button appear as soon as MoR answers.
  const lastPoll = usePosOrderPoll(lastOrder?.id, !!lastOrder && receiptOpen && !lastOrder.receipt_ready);
  useEffect(() => {
    const o = lastPoll.data;
    if (!o) return;
    setLastOrder((prev) => (prev && prev.id === o.id ? {
      ...prev,
      irn: o.irn ?? null, qr_code: o.qr_code ?? null,
      receipt_ready: o.receipt_ready ?? true, mor_label: o.mor_label ?? null,
      invoice_status: o.invoice_status ?? prev.invoice_status, stock_status: o.stock_status ?? prev.stock_status,
      invoice_error: o.invoice_error ?? null, stock_error: o.stock_error ?? null,
    } : prev));
  }, [lastPoll.data]);

  const morPending = useMorPendingOrders(session.data?.id, !!session.data);

  /** Prints the last sale's final receipt: only once MoR has registered it; reprints say COPY. */
  async function printReceipt() {
    if (!lastOrder) return;
    if (!lastOrder.receipt_ready) {
      toast.error('The receipt is printed once MoR has registered the sale and given it an IRN');
      return;
    }
    try {
      const mark = await markPrinted.mutateAsync(lastOrder.id);
      setLastOrder((prev) => (prev ? { ...prev, copy: mark.copy } : prev));
      setPrintNonce((n) => n + 1);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  useEffect(() => {
    if (printNonce > 0 && receiptRef.current) printReceiptNode(receiptRef.current);
  }, [printNonce]);

  // ── Payment ─────────────────────────────────────────────────────────────

  function openPayment() {
    if (cart.length === 0) { toast.error('Cart is empty'); return; }
    if (!hasPermission('create_pos_orders')) { toast.error('No permission to create orders'); return; }
    // Auto-select cash and pre-fill exact amount for speed
    const cashMethod = config?.payment_methods.find(m => m.type === 'cash');
    const initial: Record<string, number> = {};
    if (cashMethod) {
      initial[cashMethod.id] = totals.total;
      setActivePaymentMethod(cashMethod.id);
    }
    setPaymentAmounts(initial);
    setPaymentOpen(true);
  }

  function setPaymentForMethod(methodId: string, amount: number) {
    setPaymentAmounts(prev => ({ ...prev, [methodId]: amount }));
  }

  const totalPaid = useMemo(() =>
    Object.values(paymentAmounts).reduce((s, a) => s + (a || 0), 0),
  [paymentAmounts]);
  const changeAmount = Math.max(0, totalPaid - totals.total);
  const isFullyPaid = totalPaid >= totals.total;

  async function validatePayment() {
    if (!session.data || !isFullyPaid) return;
    try {
      const orderLines: OrderLineInput[] = cart.map(l => ({
        product_id: l.product_id, product_name: l.product_name,
        quantity: l.quantity, unit_price: l.unit_price,
        discount_percent: l.discount_percent,
        tax_code: l.tax_code ?? undefined,
        note: l.note ?? undefined, sku: l.sku ?? undefined,
        // EIMS snapshot fields
        item_code: l.item_code,
        invoice_description: l.invoice_description ?? undefined,
        uom_mor_code: l.uom_mor_code ?? undefined,
        harmonization_code: l.harmonization_code ?? undefined,
      }));
      const order = await createOrder.mutateAsync({
        session_id: session.data.id, customer_id: customerId ?? undefined,
        order_type: orderType, transaction_type: transactionType,
        lines: orderLines, notes: orderNotes || undefined,
      });
      const payments = Object.entries(paymentAmounts)
        .filter(([, amt]) => amt > 0)
        .map(([method_id, amount]) => ({ payment_method_id: method_id, amount }));
      const paid = await payOrder.mutateAsync({ orderId: order.id, data: { payments, ...(customerPhone.trim() ? { customer_phone: customerPhone.trim() } : {}) } });
      const receiptLines = cart.map(l => ({
        product_name: l.product_name, quantity: l.quantity,
        unit_price: l.unit_price, subtotal: l.quantity * l.unit_price * (1 - l.discount_percent / 100),
      }));
      const receiptPayments = Object.entries(paymentAmounts)
        .filter(([, amt]) => amt > 0)
        .map(([mid, amount]) => ({
          method: config?.payment_methods.find(m => m.id === mid)?.name ?? 'Unknown',
          amount,
        }));
      setLastOrder({
        name: order.name, total: totals.total, change: changeAmount,
        transactionType, vat: totals.vat, excise: totals.excise,
        id: order.id,
        irn: paid?.irn ?? null, qr_code: paid?.qr_code ?? null,
        receipt_ready: paid?.receipt_ready ?? true,
        mor_label: paid?.mor_label ?? null,
        copy: false,
        invoice_status: paid?.invoice_status ?? 'pending',
        stock_status: paid?.stock_status ?? 'pending',
        invoice_error: paid?.invoice_error ?? null,
        stock_error: paid?.stock_error ?? null,
        lines: receiptLines, payments: receiptPayments,
        date: new Date().toISOString(),
      });
      setPaymentOpen(false);
      setReceiptOpen(true);
      newOrder();
    } catch (e) { toast.error(errorMessage(e)); }
  }

  // ── Open session ────────────────────────────────────────────────────────

  async function handleOpenSession() {
    if (!sessionConfigId) { toast.error('Select a register'); return; }
    try {
      await openSessionMut.mutateAsync({
        config_id: sessionConfigId,
        opening_balance: sessionOpeningBalance ? parseFloat(sessionOpeningBalance) : undefined,
        opening_notes: sessionNotes || undefined,
      });
      toast.success('Register opened');
      setOpenSessionDialog(false);
    } catch (e) { toast.error(errorMessage(e)); }
  }

  // ── Barcode scanning ────────────────────────────────────────────────────

  // One path for every way a code arrives: a USB/Bluetooth scanner (anywhere on the screen, also
  // while the search field has the focus), the camera, or a code typed in the search and Enter.
  // The product is found by barcode, item code or SKU (weighed-item barcodes carry the quantity).
  const addByCode = useCallback(async (raw: string): Promise<boolean> => {
    const code = raw.trim();
    if (!code) return false;
    try {
      const product = await lookupProduct(code);
      if (product && (product.can_be_sold === false || product.available_in_pos === false)) {
        toast.error(`${product.name} is not sold in the Point of Sale. Turn on "Available in Point of Sale" on the product.`);
        return false;
      }
      if (product) {
        addToCart(product, product.scanned_quantity ?? 1);
        toast.success(`Added: ${product.name}`);
        return true;
      }
      if (hasPermission('create_products')) {
        setQuickCreateName('');
        setQuickCreatePrice('');
        setQuickCreateBarcode(code);
        setQuickCreateOpen(true);
        toast.info(`Not found: ${code}. Create a new product?`);
      } else {
        toast.error(`Not found: ${code}`);
      }
    } catch (e) { toast.error(errorMessage(e)); }
    return false;
  }, [addToCart, hasPermission]);

  useBarcodeScanner(
    (code) => { void addByCode(code); },
    { enabled: !paymentOpen && !openSessionDialog && !customerOpen && !cameraOpen },
  );

  // Full screen (kiosk): the terminal already has no ERP menus; this also hides the browser's own.
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => toast.error('This browser does not allow full screen here'));
  };

  // ── Keyboard shortcuts ──────────────────────────────────────────────────

  useShortcuts([
    { keys: 'f1', description: 'Pay', group: 'POS', run: openPayment },
    { keys: 'f2', description: 'Customer', group: 'POS', run: () => setCustomerOpen(true) },
    { keys: 'f3', description: 'Order type', group: 'POS', run: cycleOrderType },
    { keys: 'f4', description: 'Hold order', group: 'POS', run: holdOrder },
    { keys: 'f5', description: 'Held orders', group: 'POS', run: () => setHeldDrawerOpen(true) },
    { keys: 'f6', description: 'Numpad: Qty', group: 'POS', run: () => { setNumpadMode('qty'); setKeypadOpen(true); } },
    { keys: 'f7', description: 'Numpad: Discount', group: 'POS', run: () => { setNumpadMode('discount'); setKeypadOpen(true); } },
    { keys: 'f8', description: 'Numpad: Price', group: 'POS', run: () => { setNumpadMode('price'); setKeypadOpen(true); } },
    ...(isGrocery ? [{ keys: 'f9', description: 'Numpad: Weight', group: 'POS', run: () => { setNumpadMode('weight'); setKeypadOpen(true); } }] : []),
    { keys: 'f10', description: 'Floors/Tables', group: 'POS', run: () => { if (isRestaurant) setFloorView(v => !v); } },
    { keys: 'f11', description: 'Switch user', group: 'POS', run: () => { if (session.data) { setPinError(null); setPinPadOpen(true); } } },
    { keys: 'f12', description: 'New order', group: 'POS', run: newOrder },
    { keys: 'escape', description: 'Clear / Close', group: 'POS', run: () => { setSelectedLineIdx(-1); setNumpadBuffer(''); } },
    { keys: 'delete', description: 'Remove line', group: 'POS', run: () => { if (selectedLineIdx >= 0) removeLine(selectedLineIdx); } },
    { keys: '+', description: 'Qty +1', group: 'POS', run: () => { if (selectedLineIdx >= 0) adjustQty(selectedLineIdx, 1); } },
    { keys: '-', description: 'Qty -1', group: 'POS', run: () => { if (selectedLineIdx >= 0) adjustQty(selectedLineIdx, -1); } },
    { keys: '/', description: 'Search products', group: 'POS', run: () => { setFloorView(false); searchRef.current?.focus(); } },
    { keys: '?', description: 'Keyboard shortcuts', group: 'POS', run: () => setShortcutsHelpOpen(true) },
    { keys: 'mod+i', description: 'Settle invoice', group: 'POS', run: openSettleDialog },
    { keys: 'mod+s', description: 'Save (validate payment)', group: 'POS', run: () => { if (paymentOpen && isFullyPaid) validatePayment(); }, allowInInputs: true },
    { keys: 'p', description: 'Print receipt', group: 'POS', run: () => { if (receiptOpen && lastOrder) printReceipt(); } },
  ]);

  // ── Loading ─────────────────────────────────────────────────────────────

  if (session.isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-muted/50">
        <div className="text-center">
          <div className="mb-4 text-6xl animate-pulse">🏪</div>
          <p className="text-lg font-medium text-muted-foreground">Loading Point of Sale...</p>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ── RENDER ─────────────────────────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════════════════

  return (
    <div className="flex h-screen flex-col overflow-hidden select-none" style={{ touchAction: 'manipulation' }}>

      {/* ─── TOP BAR ─────────────────────────────────────────────────────── */}
      <header className={`flex items-center justify-between ${theme.accent} px-4 py-2 text-primary-foreground shadow-lg`}>
        <div className="flex items-center gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" onClick={() => navigate('/pos/sessions')} aria-label="Back" className="text-primary-foreground hover:bg-white/20">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back to POS menu</TooltipContent>
          </Tooltip>
          <div className="flex items-center gap-2">
            <span className="text-xl">{TERMINAL_TYPE_ICONS[terminalType]}</span>
            <div>
              <h1 className="text-base font-bold leading-tight">
                {config?.name ?? 'POS Terminal'}
              </h1>
              <span className="text-xs opacity-80">{TERMINAL_TYPE_LABELS[terminalType]} • {user?.full_name ?? 'Cashier'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Order type toggle */}
          <div className="flex rounded-lg bg-white/20 p-0.5">
            {(['dine_in', 'takeaway', 'delivery'] as OrderType[]).map(t => (
              <button
                key={t}
                onClick={() => setOrderType(t)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-all ${
                  orderType === t ? 'bg-card text-foreground shadow' : 'text-primary-foreground/80 hover:text-primary-foreground'
                }`}
                title={shortcutHint(ORDER_TYPE_LABELS[t], 'f3')}
              >
                {t === 'dine_in' ? '🍽️' : t === 'takeaway' ? '🛍️' : '🚗'} {ORDER_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          {/* Customer */}
          <Button
            variant="ghost" size="sm"
            onClick={() => setCustomerOpen(true)}
            className="text-primary-foreground hover:bg-white/20"
            title={shortcutHint('Customer', 'f2')}
          >
            <User className="mr-1 h-4 w-4" />
            {customerLabel || 'Guest'}
          </Button>

          {/* The cashier's own PIN, for taking over a terminal later */}
      <PinPadDialog
        open={myPinOpen}
        onOpenChange={setMyPinOpen}
        loading={setPinMut.isPending}
        error={myPinError}
        title="My POS PIN"
        description="4 to 6 digits, not all one digit or a simple sequence. You use it to take over a terminal."
        submitLabel="Save PIN"
        onSubmit={(pin) => {
          setMyPinError(null);
          setPinMut.mutate(pin, {
            onSuccess: () => { setMyPinOpen(false); toast.success('Your POS PIN is saved'); },
            onError: (err) => setMyPinError(err instanceof Error ? err.message : 'Could not save the PIN'),
          });
        }}
      />

      {/* Settle open invoices */}
          {customerId && hasPermission('register_invoice_payments') && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost" size="sm"
                  onClick={openSettleDialog}
                  className="text-primary-foreground hover:bg-white/20"
                  title={shortcutHint('Settle invoice', 'mod+i')}
                >
                  <FileText className="mr-1 h-4 w-4" />
                  Invoices
                </Button>
              </TooltipTrigger>
              <TooltipContent>Settle customer invoices (Ctrl+I)</TooltipContent>
            </Tooltip>
          )}

          {/* Sales whose final receipt waits for MoR */}
          {session.data && (morPending.data?.count ?? 0) > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost" size="sm"
                  onClick={() => setMorPendingOpen(true)}
                  className="text-primary-foreground hover:bg-primary-foreground/20"
                  title="Receipts waiting for MoR"
                  aria-label="Receipts waiting for MoR"
                >
                  <Printer className="mr-1 h-4 w-4" />
                  MoR pending
                  <Badge variant="secondary" className="ml-1 px-1.5">{morPending.data?.count}</Badge>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sales not registered with MoR yet, and registered sales whose receipt is still to print</TooltipContent>
            </Tooltip>
          )}

          {/* User switching (PIN pad) */}
          {hasPermission('switch_pos_user') && session.data && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost" size="sm"
                  onClick={() => { setPinError(null); setPinPadOpen(true); }}
                  className="text-primary-foreground hover:bg-white/20"
                  title={shortcutHint('Switch user', 'f11')}
                >
                  <Users className="mr-1 h-4 w-4" />
                  Switch
                </Button>
              </TooltipTrigger>
              <TooltipContent>Switch cashier (F11)</TooltipContent>
            </Tooltip>
          )}
          {session.data && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="My POS PIN" title="My POS PIN"
                  onClick={() => { setMyPinError(null); setMyPinOpen(true); }}
                  className="text-primary-foreground hover:bg-white/20">
                  <KeyRound className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Set my POS PIN</TooltipContent>
            </Tooltip>
          )}

          {/* EIMS transaction type (B2C/B2B/B2G) */}
          <div className="flex rounded-md bg-white/20 p-0.5">
            {(['B2C', 'B2B', 'B2G'] as TransactionType[]).map(tt => (
              <button
                key={tt}
                onClick={() => setTransactionType(tt)}
                className={`rounded px-2 py-0.5 text-[10px] font-bold transition-all ${
                  transactionType === tt ? 'bg-card text-foreground shadow' : 'text-primary-foreground/70 hover:text-primary-foreground'
                }`}
              >
                {tt}
              </button>
            ))}
          </div>

          {/* Held orders badge */}
          {heldOrders.length > 0 && (
            <Button
              variant="ghost" size="sm"
              onClick={() => setHeldDrawerOpen(true)}
              className="relative text-primary-foreground hover:bg-white/20"
              title={shortcutHint('Held orders', 'f5')}
            >
              <Pause className="mr-1 h-4 w-4" />
              Held
              <Badge className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-destructive p-0 text-xs text-destructive-foreground">
                {heldOrders.length}
              </Badge>
            </Button>
          )}

          {/* Restaurant: floor plan toggle */}
          {isRestaurant && (
            <Button
              variant="ghost" size="sm"
              onClick={() => setFloorView(v => !v)}
              className="text-primary-foreground hover:bg-white/20"
              title={shortcutHint('Floor plan', 'f10')}
            >
              {floorView ? <Grid3x3 className="mr-1 h-4 w-4" /> : <UtensilsCrossed className="mr-1 h-4 w-4" />}
              {floorView ? 'Products' : 'Tables'}
            </Button>
          )}

          {/* Full screen */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" onClick={toggleFullscreen} className="text-primary-foreground hover:bg-white/20" aria-label={fullscreen ? 'Leave full screen' : 'Full screen'}>
                {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{fullscreen ? 'Leave full screen' : 'Full screen'}</TooltipContent>
          </Tooltip>

          {/* Shortcuts help */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" onClick={() => setShortcutsHelpOpen(true)} className="text-primary-foreground hover:bg-white/20" aria-label="Keyboard shortcuts">
                <Keyboard className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Shortcuts (?)</TooltipContent>
          </Tooltip>
        </div>
      </header>

      {/* ─── MAIN CONTENT ────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ═══ LEFT PANEL: Products / Floor Plan ═══════════════════════════ */}
        <div className="flex w-[62%] flex-col border-r bg-card">
          {floorView && isRestaurant ? (
            /* ─── RESTAURANT FLOOR PLAN ──────────────────────────────── */
            <RestaurantFloor
              floors={floors.data ?? []}
              onSelectTable={(table) => {
                setSelectedTable(table);
                setFloorView(false);
                if (table.state === 'occupied' && table.active_order_id) {
                  toast.info(`Table ${table.name} — resume existing order`);
                }
              }}
            />
          ) : (
            <>
              {/* Category tabs */}
              <div className="flex items-center gap-1 overflow-x-auto border-b bg-muted/50 px-3 py-2">
                <button
                  onClick={() => setCategoryFilter(null)}
                  className={`flex-shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-all ${
                    categoryFilter === null
                      ? `${theme.accent} ${theme.fg} shadow-md`
                      : 'bg-card text-foreground hover:bg-accent border'
                  }`}
                >
                  <Star className="mr-1 inline h-3.5 w-3.5" /> All
                </button>
                {categories.data?.map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`flex-shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-all ${
                      categoryFilter === cat.id
                        ? `${theme.accent} ${theme.fg} shadow-md`
                        : 'bg-card text-foreground hover:bg-accent border'
                    }`}
                    style={cat.color && categoryFilter !== cat.id ? { borderColor: cat.color, color: cat.color } : undefined}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {/* Search bar */}
              <div className="flex items-center gap-2 border-b px-3 py-2">
                <Search className="h-5 w-5 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  type="search"
                  placeholder="Search products or scan barcode…"
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  onKeyDown={async (e) => {
                    // A code typed by hand (or a scanner too slow to be told from typing): Enter adds it.
                    if (e.key !== 'Enter' || !productSearch.trim()) return;
                    e.preventDefault();
                    if (await addByCode(productSearch)) setProductSearch('');
                  }}
                  className="border-0 shadow-none focus-visible:ring-0 text-base"
                />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button size="icon-sm" variant="ghost" onClick={() => setCameraOpen(true)} aria-label="Scan with the camera">
                      <ScanLine className="h-5 w-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Scan a barcode or QR code with the camera</TooltipContent>
                </Tooltip>
                {productSearch && (
                  <Button size="icon-sm" variant="ghost" onClick={() => setProductSearch('')} aria-label="Clear search">
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {/* Product grid */}
              <div className="flex-1 overflow-y-auto p-3">
                {productsQuery.rows.length === 0 && !productsQuery.isLoading ? (
                  <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
                    <Package className="h-16 w-16 mb-3 opacity-50" />
                    <p className="text-lg">No products found</p>
                    <p className="text-sm">Try a different category or search term</p>
                    {hasPermission('create_products') && (
                      <Button variant="outline" size="sm" className="mt-3" onClick={() => {
                        setQuickCreateName(productSearch);
                        setQuickCreatePrice('');
                        setQuickCreateBarcode('');
                        setQuickCreateOpen(true);
                      }}>
                        <Plus className="h-4 w-4 mr-1" /> Create Product
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className={`grid gap-3 ${isBar ? 'grid-cols-3' : 'grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'}`}>
                    {productsQuery.rows.map(product => (
                      <button
                        key={product.id}
                        onClick={() => addToCart(product)}
                        className="group flex flex-col items-center rounded-xl border-2 border-transparent bg-card p-3 shadow-sm transition-all hover:border-primary/60 hover:shadow-lg active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {product.image_url ? (
                          <img src={product.image_url} alt="" className="h-16 w-16 rounded-lg object-cover" />
                        ) : (
                          <div className={`flex h-16 w-16 items-center justify-center rounded-lg ${theme.bg}`}>
                            <Package className="h-8 w-8 text-muted-foreground" />
                          </div>
                        )}
                        <span className="mt-2 text-center text-sm font-medium leading-tight line-clamp-2">{product.name}</span>
                        <span className={`mt-1 text-base font-bold text-primary`}>
                          {money(parseFloat(product.sales_price))} ETB
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {productsQuery.hasNextPage && (
                  <div className="mt-4 text-center">
                    <Button variant="outline" onClick={() => productsQuery.fetchNextPage()} disabled={productsQuery.isFetchingNextPage}>
                      {productsQuery.isFetchingNextPage ? 'Loading…' : 'Load more products'}
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ═══ RIGHT PANEL: Cart + Numpad ═════════════════════════════════ */}
        <div className="flex w-[38%] flex-col bg-muted/50">

          {/* Order info bar */}
          <div className="flex items-center justify-between border-b bg-card px-3 py-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-muted-foreground" />
              <span className="font-bold text-sm">
                {selectedTable ? `Table ${selectedTable.name}` : 'Current Order'}
              </span>
              <Badge variant="outline" className="text-xs">{cart.length} items</Badge>
            </div>
            <div className="flex gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon-sm" variant={keypadOpen ? 'secondary' : 'ghost'} onClick={toggleKeypad} aria-label={keypadOpen ? 'Hide keypad' : 'Show keypad'} aria-pressed={keypadOpen}>
                    <Calculator className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{keypadOpen ? 'Hide keypad' : 'Show keypad'} (qty, discount, price)</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon-sm" variant="ghost" onClick={holdOrder} aria-label="Hold order" title={shortcutHint('Hold', 'f4')}>
                    <Pause className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Hold (F4)</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon-sm" variant="ghost" onClick={newOrder} aria-label="New order" title={shortcutHint('New', 'f12')}>
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>New order (F12)</TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* Cart lines: always keeps room (the keypad folds away on short screens) */}
          <div ref={cartListRef} className="min-h-40 flex-1 overflow-y-auto px-2 py-1">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
                <ShoppingCart className="h-12 w-12 mb-2 opacity-30" />
                <p className="text-sm">Scan or tap products to add</p>
                <p className="text-xs text-muted-foreground/60 mt-1">Press / to search</p>
              </div>
            ) : (
              <div className="space-y-1">
                {cart.map((line, idx) => {
                  const { lineTotal } = computeLineTotals(line);
                  const isSelected = idx === selectedLineIdx;
                  return (
                    <div
                      key={line.key}
                      data-cart-line={idx}
                      onClick={() => setSelectedLineIdx(idx)}
                      className={`flex items-center rounded-lg border-2 p-2 cursor-pointer transition-all ${
                        isSelected ? 'border-primary bg-accent shadow-md' : 'border-transparent bg-card hover:border-border'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="font-medium text-sm truncate">{line.product_name}</span>
                          {line.discount_percent > 0 && (
                            <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4">-{line.discount_percent}%</Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {line.quantity} × {money(line.unit_price)} ETB
                        </div>
                      </div>

                      {/* Quick qty buttons */}
                      <div className="flex items-center gap-1 mx-2">
                        <button
                          onClick={e => { e.stopPropagation(); adjustQty(idx, -1); }}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-muted hover:bg-destructive/10 transition-colors"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold">{line.quantity}</span>
                        <button
                          onClick={e => { e.stopPropagation(); adjustQty(idx, 1); }}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-muted hover:bg-success-surface transition-colors"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="font-bold text-sm w-20 text-right">{money(lineTotal)}</span>
                        <button
                          onClick={e => { e.stopPropagation(); removeLine(idx); }}
                          className="ml-1 flex h-6 w-6 items-center justify-center rounded-full hover:bg-destructive/10 transition-colors"
                          aria-label="Remove line"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Totals (compact: the cart keeps the room) */}
          <div className="border-t bg-card px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              <span>Subtotal {money(totals.subtotal)}</span>
              {totals.excise > 0 && <span>Excise {money(totals.excise)}</span>}
              {totals.discount > 0 && <span className="text-warning-foreground">Discount −{money(totals.discount)}</span>}
              {totals.vat > 0 && <span>VAT 15% {money(totals.vat)}</span>}
              {totals.tot > 0 && <span>TOT {money(totals.tot)}</span>}
              <Badge variant="outline" className="ml-auto h-4 px-1 text-[10px]">
                {TRANSACTION_TYPE_LABELS[transactionType]?.split('·')[0]?.trim() ?? transactionType}
              </Badge>
            </div>
            <div className="flex items-baseline justify-between text-xl font-black">
              <span>TOTAL</span>
              <span>{money(totals.total)} ETB</span>
            </div>
          </div>

          {/* Keypad: hidden by default on short screens, so the order stays visible; the cashier can open it. */}
          {keypadOpen && (
            <div className="border-t bg-card px-3 py-2">
              <div className="mb-1.5 flex items-center gap-1">
                {([
                  { mode: 'qty' as NumpadMode, label: 'Qty', key: 'F6' },
                  { mode: 'discount' as NumpadMode, label: 'Disc %', key: 'F7' },
                  { mode: 'price' as NumpadMode, label: 'Price', key: 'F8' },
                  ...(isGrocery ? [{ mode: 'weight' as NumpadMode, label: 'Kg', key: 'F9' }] : []),
                ]).map(({ mode, label, key }) => (
                  <button
                    key={mode}
                    onClick={() => setNumpadMode(mode)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                      numpadMode === mode ? `${theme.accent} ${theme.fg} shadow` : 'bg-muted text-foreground hover:bg-accent'
                    }`}
                    title={shortcutHint(label, key.toLowerCase())}
                  >
                    {label}
                  </button>
                ))}
                <div className="ml-auto min-w-20 rounded-md border bg-muted px-2 py-1 text-right font-mono text-base font-bold">
                  {numpadBuffer || '0'}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['7', '8', '9', '⌫', '4', '5', '6', 'C', '1', '2', '3'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => (d === 'C' ? setNumpadBuffer('') : d === '⌫' ? backspace() : pushDigit(d))}
                    className={`flex h-9 items-center justify-center rounded-md text-base font-bold transition-all active:scale-95 ${
                      d === 'C' ? 'bg-warning-surface text-warning-foreground' : d === '⌫' ? 'bg-destructive-surface text-destructive' : 'bg-muted text-foreground hover:bg-accent'
                    }`}
                    aria-label={d === 'C' ? 'Clear' : d === '⌫' ? 'Backspace' : d}
                  >
                    {d}
                  </button>
                ))}
                <button
                  onClick={applyNumpad}
                  disabled={selectedLineIdx < 0 || !numpadBuffer}
                  className={`row-span-2 flex items-center justify-center rounded-md text-lg font-bold transition-all active:scale-95 ${theme.accent} ${theme.fg} disabled:opacity-40`}
                  aria-label="Apply to the selected line"
                  title="Apply to the selected line"
                >
                  ✓
                </button>
                {(['.', '0', '00'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => pushDigit(d)}
                    className="flex h-9 items-center justify-center rounded-md bg-muted text-base font-bold text-foreground transition-all hover:bg-accent active:scale-95"
                    aria-label={d}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PAY button */}
          <div className="border-t p-2">
            <button
              onClick={openPayment}
              disabled={cart.length === 0}
              className={`flex w-full items-center justify-center gap-3 rounded-xl py-3 text-lg font-black transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${theme.payBtn} shadow-lg`}
              title={shortcutHint('Payment', 'f1')}
            >
              <CreditCard className="h-5 w-5" />
              PAY {cart.length > 0 ? `${money(totals.total)} ETB` : ''} (F1)
            </button>
          </div>
        </div>
      </div>

      {/* ═══ DIALOGS ═════════════════════════════════════════════════════════ */}

      {/* Open Session */}
      <Dialog open={openSessionDialog} onOpenChange={setOpenSessionDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Store className="h-6 w-6" /> Open Register
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-base font-medium">Select Terminal</Label>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {(configs.data ?? []).map(c => (
                  <button
                    key={c.id}
                    onClick={() => setSessionConfigId(c.id)}
                    className={`flex flex-col items-center rounded-xl border-2 p-4 transition-all ${
                      sessionConfigId === c.id ? 'border-primary bg-primary/10 shadow-md' : 'border-border hover:border-border/80'
                    }`}
                  >
                    <span className="text-3xl mb-1">{TERMINAL_TYPE_ICONS[c.terminal_type ?? 'retail']}</span>
                    <span className="font-bold text-sm">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{TERMINAL_TYPE_LABELS[c.terminal_type ?? 'retail']}</span>
                    {c.current_session_state === 'opened' && (
                      <Badge variant="warning-surface" className="mt-1 text-[10px]">In use</Badge>
                    )}
                  </button>
                ))}
                {(!configs.data || configs.data.length === 0) && (
                  <div className="col-span-2 py-8 text-center text-muted-foreground">
                    <p>No terminals configured</p>
                    <Button variant="link" onClick={() => navigate('/pos/settings')}>Go to POS Settings</Button>
                  </div>
                )}
              </div>
            </div>
            <div>
              <Label>Opening Cash Balance (ETB)</Label>
              <Input
                type="number" step="0.01" min="0"
                value={sessionOpeningBalance}
                onChange={e => setSessionOpeningBalance(e.target.value)}
                placeholder="0.00"
                className="text-lg font-mono mt-1"
              />
            </div>
            <div>
              <Label>Notes (optional)</Label>
              <Input value={sessionNotes} onChange={e => setSessionNotes(e.target.value)} placeholder="Opening notes…" className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => navigate('/pos/sessions')}>Cancel</Button>
            <Button onClick={handleOpenSession} disabled={!sessionConfigId || openSessionMut.isPending}>
              {openSessionMut.isPending ? 'Opening…' : 'Open Register'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment */}
      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black">
              Payment — {money(totals.total)} ETB
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Payment method buttons */}
            <div className="grid grid-cols-3 gap-3">
              {config?.payment_methods.map(method => {
                const Icon = PAYMENT_METHOD_ICONS[method.type] ?? CircleDollarSign;
                const amt = paymentAmounts[method.id] ?? 0;
                const isActive = activePaymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    onClick={() => {
                      if (activePaymentMethod !== method.id) setGatewayTx(null);
                      setActivePaymentMethod(method.id);
                      if (!paymentAmounts[method.id]) {
                        const remaining = totals.total - Object.entries(paymentAmounts)
                          .filter(([k]) => k !== method.id).reduce((s, [, v]) => s + v, 0);
                        setPaymentForMethod(method.id, Math.max(0, remaining));
                      }
                    }}
                    className={`flex flex-col items-center rounded-xl border-2 p-4 transition-all ${
                      isActive ? 'border-primary bg-primary/10 shadow-lg' : amt > 0 ? 'border-success/60 bg-success-surface' : 'border-border hover:border-border/80'
                    }`}
                  >
                    <Icon className={`h-8 w-8 mb-1 ${isActive ? 'text-primary' : amt > 0 ? 'text-success-foreground' : 'text-muted-foreground'}`} />
                    <span className="font-bold text-sm">{method.name}</span>
                    {amt > 0 && <span className="text-sm font-mono text-success-foreground mt-1">{money(amt)} ETB</span>}
                  </button>
                );
              })}
            </div>

            {/* Amount entry for active method */}
            {activePaymentMethod && (
              <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4">
                <Label className="text-sm font-medium text-primary">
                  {config?.payment_methods.find(m => m.id === activePaymentMethod)?.name} Amount
                </Label>
                <Input
                  type="number" step="0.01" min="0"
                  value={paymentAmounts[activePaymentMethod] ?? ''}
                  onChange={e => setPaymentForMethod(activePaymentMethod, parseFloat(e.target.value) || 0)}
                  className="mt-1 text-2xl font-mono font-bold text-center h-14"
                  autoFocus
                />

                {/* Quick cash buttons */}
                {config?.payment_methods.find(m => m.id === activePaymentMethod)?.type === 'cash' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm" variant="outline"
                      onClick={() => setPaymentForMethod(activePaymentMethod, totals.total)}
                      className="bg-success-surface border-success/40 text-success-foreground font-bold"
                    >
                      Exact {money(totals.total)}
                    </Button>
                    {QUICK_CASH.filter(a => a >= totals.total * 0.5).slice(0, 5).map(amt => (
                      <Button
                        key={amt} size="sm" variant="outline"
                        onClick={() => setPaymentForMethod(activePaymentMethod, amt)}
                      >
                        {amt}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Telebirr and card payments, recorded with their reference */}
            {activePaymentMethod && (() => {
              const m = config?.payment_methods.find((pm) => pm.id === activePaymentMethod);
              if (!m || (m.type !== 'telebirr' && m.type !== 'card')) return null;
              return (
                <GatewayPaymentPanel kind={m.type} paymentMethodId={m.id} amount={paymentAmounts[m.id] ?? 0}
                  shortCode={m.gateway_config?.short_code ?? null} tx={gatewayTx} onTx={setGatewayTx} />
              );
            })()}

            {/* EIMS tax breakdown */}
            <div className="rounded-xl border bg-muted/50 p-3 text-sm space-y-1">
              <div className="flex justify-between font-medium">
                <span>Transaction type</span>
                <Badge variant="outline">{transactionType} — {TRANSACTION_TYPE_LABELS[transactionType]?.split('·')[1]?.trim() ?? ''}</Badge>
              </div>
              {totals.excise > 0 && (
                <div className="flex justify-between text-muted-foreground"><span>Excise duty</span><span>{money(totals.excise)} ETB</span></div>
              )}
              {totals.vat > 0 && (
                <div className="flex justify-between text-muted-foreground"><span>VAT 15%</span><span>{money(totals.vat)} ETB</span></div>
              )}
              {totals.tot > 0 && (
                <div className="flex justify-between text-muted-foreground"><span>TOT</span><span>{money(totals.tot)} ETB</span></div>
              )}
              {/* Buyer requirements warning for B2B/B2G */}
              {BUYER_REQUIREMENTS[transactionType].length > 0 && !customerId && (
                <div className="rounded-lg bg-warning-surface border border-warning/30 p-2 text-xs text-warning-foreground">
                  {transactionType} requires a customer with TIN. Add a customer or switch to B2C.
                </div>
              )}
            </div>

            {/* Optional phone: the customer is texted the invoice and receipt (one SMS) once MoR registers them. */}
            <div className="space-y-1">
              <label htmlFor="pos-customer-phone" className="text-sm font-medium">Customer phone for SMS receipt (optional)</label>
              <Input id="pos-customer-phone" inputMode="tel" autoComplete="off" placeholder="0911 234 567" value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)} onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && e.key !== 'Escape') e.stopPropagation(); }} />
              {customerPhone.trim() && !phoneLooksValid(customerPhone) && <p className="text-xs text-destructive">Type a mobile number like 0911 234 567 or +251911234567</p>}
            </div>

            {/* Summary bar */}
            <div className="flex items-center justify-between rounded-xl bg-muted p-4">
              <div>
                <div className="text-sm text-muted-foreground">Paid</div>
                <div className="text-xl font-bold">{money(totalPaid)} ETB</div>
              </div>
              <div className="text-center">
                <div className="text-sm text-muted-foreground">Remaining</div>
                <div className={`text-xl font-bold ${isFullyPaid ? 'text-success-foreground' : 'text-destructive'}`}>
                  {isFullyPaid ? '✓ Paid' : `${money(totals.total - totalPaid)} ETB`}
                </div>
              </div>
              {changeAmount > 0 && (
                <div className="text-right">
                  <div className="text-sm text-muted-foreground">Change</div>
                  <div className="text-2xl font-black text-success-foreground animate-pulse">{money(changeAmount)} ETB</div>
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPaymentOpen(false)}>Cancel (Esc)</Button>
            <Button
              onClick={validatePayment}
              disabled={!isFullyPaid || createOrder.isPending || payOrder.isPending || (!!customerPhone.trim() && !phoneLooksValid(customerPhone))}
              className={`min-w-[200px] text-lg font-bold py-5 ${theme.payBtn}`}
            >
              {createOrder.isPending || payOrder.isPending ? 'Processing…' : `Validate Payment (Ctrl+S)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receipt */}
      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="max-w-md text-center">
          <div className="py-4">
            <div className="text-5xl mb-3">✅</div>
            <h2 className="text-2xl font-black mb-2">Order Complete!</h2>
            <p className="text-3xl font-mono font-bold mb-1">{lastOrder?.name}</p>
            <p className="text-xl">{lastOrder ? money(lastOrder.total) : ''} ETB</p>
            {lastOrder && lastOrder.change > 0 && (
              <div className="mt-3 rounded-xl bg-success-surface p-3">
                <span className="text-sm text-success-foreground">Change due:</span>
                <div className="text-3xl font-black text-success-foreground">{money(lastOrder.change)} ETB</div>
              </div>
            )}
            {lastOrder && (
              <div className="mt-3 space-y-1 text-sm text-left">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Transaction</span>
                  <Badge variant="outline">{lastOrder.transactionType}</Badge>
                </div>
                {lastOrder.vat > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>VAT 15%</span><span>{money(lastOrder.vat)} ETB</span>
                  </div>
                )}
                {lastOrder.excise > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Excise</span><span>{money(lastOrder.excise)} ETB</span>
                  </div>
                )}
                {lastOrder.irn && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>IRN</span><span className="font-mono text-xs">{lastOrder.irn}</span>
                  </div>
                )}
                {lastOrder.qr_code && (
                  <div className="mt-2 flex justify-center">
                    <MorQr value={lastOrder.qr_code} fallback={lastOrder.irn} size={96} />
                  </div>
                )}
                {!lastOrder.receipt_ready && (
                  <div className="mt-1 rounded-md border border-warning/30 bg-warning-surface p-2 text-xs text-warning-foreground">
                    <div className="font-medium">Waiting for MoR: {lastOrder.mor_label ?? 'registration pending'}</div>
                    <div>The final receipt is printed as soon as MoR gives the IRN. You can go on selling; the sale stays under MoR pending.</div>
                  </div>
                )}
                {(lastOrder.invoice_status === 'failed' || lastOrder.stock_status === 'failed') && (
                  <div className="mt-2 rounded-lg bg-destructive/10 border border-destructive/20 p-2 text-xs text-destructive">
                    {lastOrder.invoice_status === 'failed' && <div>Invoice: {lastOrder.invoice_error || 'Failed'}</div>}
                    {lastOrder.stock_status === 'failed' && <div>Stock: {lastOrder.stock_error || 'Failed'}</div>}
                    <div className="mt-1 font-medium">Use Orders page to retry.</div>
                  </div>
                )}
                {(lastOrder.invoice_status === 'pending' || lastOrder.stock_status === 'pending') && (
                  <div className="mt-2 text-xs text-warning-foreground">Processing invoice and stock…</div>
                )}
              </div>
            )}
            {/* Receipt preview (hidden on screen, used for printing) */}
            {lastOrder && (
              <div className="hidden">
                <PosReceipt
                  ref={receiptRef}
                  data={{
                    companyName: companySettings.settingsQuery.data?.company_name,
                    companyTin: companySettings.settingsQuery.data?.tax_id,
                    companyAddress: companySettings.settingsQuery.data?.company_address,
                    orderName: lastOrder.name,
                    orderDate: lastOrder.date,
                    transactionType: lastOrder.transactionType,
                    lines: lastOrder.lines,
                    vat: lastOrder.vat,
                    excise: lastOrder.excise,
                    total: lastOrder.total,
                    payments: lastOrder.payments,
                    change: lastOrder.change,
                    irn: lastOrder.irn,
                    qrCode: lastOrder.qr_code,
                    copy: lastOrder.copy,
                    receiptHeader: config?.receipt_header,
                    receiptFooter: config?.receipt_footer,
                    paperSize: config?.receipt_paper_size ?? '80mm',
                  }}
                />
              </div>
            )}
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button onClick={printReceipt} variant="outline" className="w-full py-3 text-lg"
              disabled={!lastOrder?.receipt_ready || markPrinted.isPending}
              title={lastOrder?.receipt_ready === false ? 'Printed once MoR has registered the sale' : 'Print receipt (P)'} aria-label="Print receipt">
              <Printer className="mr-2 h-5 w-5" /> {lastOrder?.receipt_ready === false ? 'Receipt after MoR registers the sale' : 'Print Receipt'}
            </Button>
            <Button onClick={() => setReceiptOpen(false)} className="w-full py-3 text-lg font-bold">
              New Sale (F12)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MorPendingDialog open={morPendingOpen} onOpenChange={setMorPendingOpen} sessionId={session.data?.id} config={config} />

      {/* Customer Picker */}
      <Dialog open={customerOpen} onOpenChange={setCustomerOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Select Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {customerId && (
              <div className="flex items-center justify-between rounded-lg bg-primary/10 p-2">
                <span className="text-sm font-medium">{customerLabel}</span>
                <Button size="sm" variant="ghost" onClick={clearCustomer}>Clear</Button>
              </div>
            )}
            <CustomerField
              value={customerId}
              valueLabel={customerLabel}
              transactionType={transactionType as 'B2C' | 'B2B' | 'B2G'}
              onChange={handleCustomerChange}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Held Orders */}
      <Dialog open={heldDrawerOpen} onOpenChange={setHeldDrawerOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Held Orders ({heldOrders.length})</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {heldOrders.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No held orders</p>
            ) : heldOrders.map(held => (
              <button
                key={held.id}
                onClick={() => recallOrder(held)}
                className="flex w-full items-center justify-between rounded-xl border p-3 text-left hover:bg-accent transition-colors"
              >
                <div>
                  <div className="font-bold text-sm">{held.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {held.lines.length} items • {money(computeTotals(held.lines).total)} ETB
                  </div>
                  <div className="text-xs text-muted-foreground/60">
                    {new Date(held.heldAt).toLocaleTimeString()}
                  </div>
                </div>
                <Play className="h-5 w-5 text-primary" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Keyboard Shortcuts Help */}
      <Dialog open={shortcutsHelpOpen} onOpenChange={setShortcutsHelpOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Keyboard className="h-5 w-5" /> Keyboard Shortcuts
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            {[
              ['F1', 'Open payment'],
              ['F2', 'Select customer'],
              ['F3', 'Cycle order type'],
              ['F4', 'Hold current order'],
              ['F5', 'Show held orders'],
              ['F6', 'Numpad → Quantity'],
              ['F7', 'Numpad → Discount %'],
              ['F8', 'Numpad → Price'],
              ...(isGrocery ? [['F9', 'Numpad → Weight']] : []),
              ...(isRestaurant ? [['F10', 'Toggle floor plan']] : []),
              ['F11', 'Switch cashier'],
              ['F12', 'New order'],
              ['/', 'Focus product search'],
              ['+', 'Increase quantity'],
              ['−', 'Decrease quantity'],
              ['Delete', 'Remove selected line'],
              ['Escape', 'Clear selection'],
              ['Ctrl+S', 'Validate payment'],
              ['?', 'This help'],
            ].map(([key, desc]) => (
              <div key={key} className="flex justify-between py-1 border-b border-dashed border-border">
                <span className="text-muted-foreground">{desc}</span>
                <kbd className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-bold">{key}</kbd>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <BarcodeScanDialog open={cameraOpen} onOpenChange={setCameraOpen} onDetected={(code) => { void addByCode(code); }} title="Scan a product" description="Barcode or QR code of the product, its item code or SKU." />

      {/* PIN Pad for user switching */}
      <PinPadDialog
        open={pinPadOpen}
        onOpenChange={setPinPadOpen}
        loading={switchUserMut.isPending}
        error={pinError}
        title="Switch Cashier"
        description="Pick who takes over and type their PIN. Five wrong PINs lock it for 15 minutes."
        cashiers={cashiersQ.data ?? []}
        onSubmit={(pin, userId) => {
          if (!session.data) return;
          setPinError(null);
          switchUserMut.mutate(
            { sessionId: session.data.id, pin, user_id: userId },
            {
              onSuccess: (data) => {
                setPinPadOpen(false);
                localStorage.setItem('tenant_user', JSON.stringify(data.user));
                // The new cashier's own sign-in and permissions apply after the reload.
                toast.success(`Switched to ${data.user.full_name}`);
                window.location.reload();
              },
              onError: (err) => {
                setPinError(err instanceof Error ? err.message : 'Switch failed');
              },
            },
          );
        }}
      />

      {/* Settle open invoices */}
      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {settleInvoice ? `Pay ${settleInvoice.name}` : `Open Invoices — ${customerLabel}`}
            </DialogTitle>
          </DialogHeader>

          {!settleInvoice ? (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {settleLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin h-6 w-6 rounded-full border-2 border-primary border-t-transparent" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading invoices…</span>
                </div>
              ) : settleInvoices.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No open invoices for this customer</p>
              ) : settleInvoices.map(inv => (
                <button
                  key={inv.id}
                  onClick={() => selectSettleInvoice(inv)}
                  className="flex w-full items-center justify-between rounded-xl border p-3 text-left hover:bg-accent transition-colors"
                >
                  <div>
                    <div className="font-bold text-sm">{inv.name ?? 'Draft'}</div>
                    <div className="text-xs text-muted-foreground">
                      {inv.invoice_date} • {inv.origin ?? 'Direct invoice'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-sm">{money(Number(inv.amount_residual))} ETB</div>
                    <div className="text-xs text-muted-foreground">
                      of {money(Number(inv.amount_total))} • {inv.payment_state === 'partial' ? 'Partially paid' : 'Not paid'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted p-3 space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Invoice</span>
                  <span className="font-bold">{settleInvoice.name}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Total</span>
                  <span>{money(Number(settleInvoice.amount_total))} ETB</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Already paid</span>
                  <span>{money(Number(settleInvoice.amount_paid ?? 0))} ETB</span>
                </div>
                <div className="flex justify-between text-sm font-bold border-t pt-1">
                  <span>Remaining</span>
                  <span className="text-destructive">{money(Number(settleInvoice.amount_residual))} ETB</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Payment Amount</Label>
                <Input
                  type="number" step="0.01" min="0.01"
                  max={Number(settleInvoice.amount_residual)}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <Label>Payment Method</Label>
                <div className="grid grid-cols-3 gap-2">
                  {config?.payment_methods.filter(m => m.type !== 'customer_account').map(m => {
                    const Icon = PAYMENT_METHOD_ICONS[m.type] ?? CircleDollarSign;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setSettleMethod(m.id)}
                        className={`flex items-center gap-1 rounded-lg border-2 p-2 text-sm font-medium transition-all ${
                          settleMethod === m.id ? 'border-primary bg-primary/10' : 'border-transparent bg-muted hover:bg-accent'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSettleInvoice(null)}>Back</Button>
                <Button
                  onClick={settlePayment}
                  disabled={registerPayment.isPending || !settleMethod || !settleAmount}
                >
                  {registerPayment.isPending ? 'Processing…' : `Pay ${settleAmount ? money(parseFloat(settleAmount)) : '0.00'} ETB`}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Quick-create product */}
      <Dialog open={quickCreateOpen} onOpenChange={setQuickCreateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Create Product</DialogTitle>
          </DialogHeader>
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!quickCreateName.trim()) { toast.error('Enter a product name'); return; }
            try {
              const input: ProductInput = {
                name: quickCreateName.trim(),
                sales_price: quickCreatePrice ? parseFloat(quickCreatePrice) : undefined,
                can_be_sold: true,
                available_in_pos: true,
                barcodes: quickCreateBarcode ? [{ barcode: quickCreateBarcode, is_primary: true }] : [],
              };
              const product = await createProduct.mutateAsync(input);
              toast.success(`Created: ${product.name}`);
              addToCart({
                ...product,
                sales_price: String(product.sales_price ?? input.sales_price ?? 0),
                barcodes: product.barcodes ?? [],
              } as Product);
              setQuickCreateOpen(false);
            } catch (err) { toast.error(errorMessage(err)); }
          }} className="space-y-3">
            <div className="space-y-2">
              <Label>Product Name</Label>
              <Input
                value={quickCreateName}
                onChange={(e) => setQuickCreateName(e.target.value)}
                placeholder="e.g. Coca-Cola 300ml"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label>Sales Price (ETB)</Label>
              <Input
                type="number" step="0.01" min="0"
                value={quickCreatePrice}
                onChange={(e) => setQuickCreatePrice(e.target.value)}
                placeholder="0.00"
              />
            </div>
            {quickCreateBarcode && (
              <div className="space-y-2">
                <Label>Barcode</Label>
                <Input value={quickCreateBarcode} readOnly className="font-mono text-muted-foreground" />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setQuickCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createProduct.isPending}>
                {createProduct.isPending ? 'Creating…' : 'Create & Add to Cart'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ── RESTAURANT FLOOR PLAN COMPONENT ──────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

function RestaurantFloor({ floors, onSelectTable }: { floors: PosFloor[]; onSelectTable: (table: PosTable) => void }) {
  const [activeFloor, setActiveFloor] = useState(0);
  const floor = floors[activeFloor];

  if (floors.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
        <UtensilsCrossed className="h-16 w-16 mb-3 opacity-50" />
        <p className="text-lg font-medium">No floor plans configured</p>
        <p className="text-sm">Set up tables in POS Settings</p>
      </div>
    );
  }

  const TABLE_COLORS: Record<string, string> = {
    available: 'bg-success-surface border-success/60 text-success-foreground hover:bg-success-surface/80',
    occupied: 'bg-warning-surface border-warning/60 text-warning-foreground hover:bg-warning-surface/80',
    reserved: 'bg-info-surface border-info/60 text-info-foreground hover:bg-info-surface/80',
  };

  return (
    <div className="flex h-full flex-col">
      {/* Floor tabs */}
      {floors.length > 1 && (
        <div className="flex gap-2 border-b bg-muted/50 p-2">
          {floors.map((f, i) => (
            <button
              key={f.id}
              onClick={() => setActiveFloor(i)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                i === activeFloor ? 'bg-primary text-primary-foreground shadow-md' : 'bg-card text-foreground hover:bg-accent border'
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      {/* Floor name */}
      <div className="border-b bg-primary/5 px-4 py-2">
        <h3 className="font-bold text-foreground">{floor?.name ?? 'Floor'}</h3>
        <div className="flex gap-4 text-xs mt-1">
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-success" /> Available</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-warning" /> Occupied</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-info" /> Reserved</span>
        </div>
      </div>

      {/* Tables grid */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-4 gap-4 xl:grid-cols-5">
          {floor?.tables.map(table => (
            <button
              key={table.id}
              onClick={() => onSelectTable(table)}
              className={`flex flex-col items-center justify-center rounded-xl border-2 p-4 transition-all active:scale-95 min-h-[100px] ${TABLE_COLORS[table.state]}`}
            >
              <span className="text-2xl mb-1">
                {table.shape === 'round' ? '⬤' : '⬛'}
              </span>
              <span className="font-bold text-sm">{table.name}</span>
              <span className="text-xs">{table.seats} seats</span>
              <Badge variant="outline" className="mt-1 text-[10px]">
                {table.state === 'available' ? 'Free' : table.state === 'occupied' ? 'In Use' : 'Reserved'}
              </Badge>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
