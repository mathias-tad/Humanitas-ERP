import { useState } from 'react';
import { Loader2, Plus, Settings, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  usePosConfigs,
  useSavePosConfig,
  useDeletePosConfig,
  usePosPaymentMethods,
  useSavePaymentMethod,
  useDeletePaymentMethod,
  usePosCategories,
  useSavePosCategory,
  useDeletePosCategory,
  usePosFloors,
  type PosConfig,
  type PosPaymentMethod,
  type PosCategory,
  type PosConfigInput,
  type PaymentMethodInput,
  type PosCategoryInput,
} from '@/hooks/usePOS';

export default function POSSettingsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('terminals');

  const canEdit = hasPermission('edit_pos_settings');

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="POS Settings"
        description="Configure POS terminals, payment methods, product categories, floor plans, and restaurant table layouts."
        actions={
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-muted-foreground" />
          </div>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="terminals">Terminals</TabsTrigger>
          <TabsTrigger value="payments">Payment Methods</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="floors">Floors & Tables</TabsTrigger>
        </TabsList>

        <TabsContent value="terminals" className="space-y-4">
          <TerminalsTab canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="payments" className="space-y-4">
          <PaymentMethodsTab canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="categories" className="space-y-4">
          <CategoriesTab canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="floors" className="space-y-4">
          <FloorsTab canEdit={canEdit} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TerminalsTab({ canEdit }: { canEdit: boolean }) {
  const { data: configs, isLoading } = usePosConfigs();
  const deleteConfig = useDeletePosConfig();
  const [editDialog, setEditDialog] = useState(false);
  const [editingConfig, setEditingConfig] = useState<PosConfig | null>(null);

  const handleCreate = () => {
    setEditingConfig(null);
    setEditDialog(true);
  };

  const handleEdit = (config: PosConfig) => {
    setEditingConfig(config);
    setEditDialog(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this terminal configuration?')) return;
    try {
      await deleteConfig.mutateAsync(id);
      toast.success('Terminal deleted');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  useShortcuts([
    ...(canEdit ? [{ keys: 'n', description: 'New terminal', group: 'POS Settings', run: handleCreate }] : []),
  ]);

  return (
    <>
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={handleCreate} title={shortcutHint('New terminal', 'n')}>
            <Plus className="mr-2 h-4 w-4" /> New Terminal
          </Button>
        </div>
      )}

      {isLoading && (
        <div className="py-10 text-center text-muted-foreground">
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        </div>
      )}

      {!isLoading && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead>Restaurant Mode</TableHead>
                <TableHead>Allow Discount</TableHead>
                <TableHead>Allow Refunds</TableHead>
                {canEdit && <TableHead className="w-24">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {configs?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canEdit ? 7 : 6} className="py-12 text-center text-muted-foreground">
                    No terminals configured yet.
                  </TableCell>
                </TableRow>
              )}
              {configs?.map((c) => (
                <TableRow key={c.id} className="erp-table-row">
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.code}</TableCell>
                  <TableCell>{c.warehouse_name || '—'}</TableCell>
                  <TableCell>{c.is_restaurant ? 'Yes' : 'No'}</TableCell>
                  <TableCell>{c.allow_discount ? 'Yes' : 'No'}</TableCell>
                  <TableCell>{c.allow_refunds ? 'Yes' : 'No'}</TableCell>
                  {canEdit && (
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button size="icon-sm" variant="ghost" onClick={() => handleEdit(c)} aria-label="Edit terminal">
                          <Settings className="h-4 w-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => handleDelete(c.id)} aria-label="Delete terminal">
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Mounted only while open, so the form always starts from the terminal being edited. */}
      {editDialog && <ConfigDialog config={editingConfig} open={editDialog} onOpenChange={setEditDialog} />}
    </>
  );
}

function ConfigDialog({ config, open, onOpenChange }: { config: PosConfig | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const saveConfig = useSavePosConfig();
  const [form, setForm] = useState<PosConfigInput>(() => config ? {
    name: config.name,
    code: config.code || '',
    warehouse_id: config.warehouse_id || undefined,
    is_restaurant: config.is_restaurant,
    allow_discount: config.allow_discount,
    allow_price_override: config.allow_price_override,
    allow_refunds: config.allow_refunds,
    receipt_header: config.receipt_header || undefined,
    receipt_footer: config.receipt_footer || undefined,
    receipt_paper_size: config.receipt_paper_size || '80mm',
    blind_close: config.blind_close ?? false,
    receipt_printer: config.receipt_printer || undefined,
    cash_drawer: config.cash_drawer || undefined,
    customer_display: config.customer_display || undefined,
  } : {
    name: '',
    code: '',
    warehouse_id: undefined,
    is_restaurant: false,
    allow_discount: false,
    allow_price_override: false,
    allow_refunds: false,
    receipt_header: undefined,
    receipt_footer: undefined,
    receipt_paper_size: '80mm',
    blind_close: false,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveConfig.mutateAsync({ id: config?.id, data: form });
      toast.success(config ? 'Terminal updated' : 'Terminal created');
      onOpenChange(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{config ? 'Edit Terminal' : 'New Terminal'}</DialogTitle>
          <DialogDescription>Configure a POS register terminal</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code">Code</Label>
              <Input id="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="restaurant">Restaurant Mode</Label>
              <Switch id="restaurant" checked={form.is_restaurant} onCheckedChange={(checked) => setForm({ ...form, is_restaurant: checked })} />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="discount">Allow Discount</Label>
              <Switch id="discount" checked={form.allow_discount} onCheckedChange={(checked) => setForm({ ...form, allow_discount: checked })} />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="price-override">Allow Price Override</Label>
              <Switch id="price-override" checked={form.allow_price_override} onCheckedChange={(checked) => setForm({ ...form, allow_price_override: checked })} />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="refunds">Allow Refunds</Label>
              <Switch id="refunds" checked={form.allow_refunds} onCheckedChange={(checked) => setForm({ ...form, allow_refunds: checked })} />
            </div>
          </div>
          <div className="border-t pt-4 space-y-3">
            <h4 className="font-medium text-sm">Receipt & Closing</h4>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="paper-size">Receipt Paper Size</Label>
                <Select value={form.receipt_paper_size || '80mm'} onValueChange={(v) => setForm({ ...form, receipt_paper_size: v as '80mm' | '58mm' })}>
                  <SelectTrigger id="paper-size">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="80mm">80 mm (standard)</SelectItem>
                    <SelectItem value="58mm">58 mm (compact)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="blind-close">Blind Close</Label>
                <p className="text-xs text-muted-foreground">Cashier counts cash without seeing the expected amount</p>
              </div>
              <Switch id="blind-close" checked={form.blind_close ?? false} onCheckedChange={(checked) => setForm({ ...form, blind_close: checked })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="receipt-header">Receipt Header</Label>
              <Input id="receipt-header" value={form.receipt_header || ''} onChange={(e) => setForm({ ...form, receipt_header: e.target.value || undefined })} placeholder="Custom header text" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="receipt-footer">Receipt Footer</Label>
              <Input id="receipt-footer" value={form.receipt_footer || ''} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value || undefined })} placeholder="Custom footer text" />
            </div>
          </div>
          <div className="border-t pt-4 space-y-3">
            <h4 className="font-medium text-sm">Hardware Peripherals</h4>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Receipt Printer</Label>
                  <p className="text-xs text-muted-foreground">ESC/POS thermal printer for receipts</p>
                </div>
                <Switch
                  checked={!!form.receipt_printer}
                  onCheckedChange={(checked) => setForm({
                    ...form,
                    receipt_printer: checked ? { type: 'escpos', connection: 'network', ip: '', port: 9100 } : undefined,
                  })}
                />
              </div>
              {form.receipt_printer && (
                <div className="grid grid-cols-3 gap-2 pl-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Connection</Label>
                    <Select
                      value={form.receipt_printer.connection}
                      onValueChange={(v) => setForm({ ...form, receipt_printer: { ...form.receipt_printer!, connection: v as 'network' | 'usb' | 'bluetooth' } })}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="network">Network (TCP)</SelectItem>
                        <SelectItem value="usb">USB</SelectItem>
                        <SelectItem value="bluetooth">Bluetooth</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.receipt_printer.connection === 'network' && (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs">IP Address</Label>
                        <Input value={form.receipt_printer.ip || ''} onChange={(e) => setForm({ ...form, receipt_printer: { ...form.receipt_printer!, ip: e.target.value } })} placeholder="192.168.1.100" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Port</Label>
                        <Input type="number" value={form.receipt_printer.port || 9100} onChange={(e) => setForm({ ...form, receipt_printer: { ...form.receipt_printer!, port: parseInt(e.target.value) || 9100 } })} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Cash Drawer</Label>
                  <p className="text-xs text-muted-foreground">Electronic cash drawer via printer RJ11</p>
                </div>
                <Switch
                  checked={!!form.cash_drawer?.enabled}
                  onCheckedChange={(checked) => setForm({
                    ...form,
                    cash_drawer: checked ? { enabled: true, printer_kick: true, pulse_pin: 0 } : { enabled: false },
                  })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Customer Display</Label>
                  <p className="text-xs text-muted-foreground">Customer-facing display showing cart total</p>
                </div>
                <Switch
                  checked={!!form.customer_display}
                  onCheckedChange={(checked) => setForm({
                    ...form,
                    customer_display: checked ? { type: 'line_display', connection: 'network', ip: '', port: 9100 } : undefined,
                  })}
                />
              </div>
              {form.customer_display && (
                <div className="grid grid-cols-3 gap-2 pl-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Type</Label>
                    <Select
                      value={form.customer_display.type}
                      onValueChange={(v) => setForm({ ...form, customer_display: { ...form.customer_display!, type: v as 'line_display' | 'screen' } })}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="line_display">Line Display (2x20)</SelectItem>
                        <SelectItem value="screen">Full Screen</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.customer_display.connection === 'network' && (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs">IP Address</Label>
                        <Input value={form.customer_display.ip || ''} onChange={(e) => setForm({ ...form, customer_display: { ...form.customer_display!, ip: e.target.value } })} placeholder="192.168.1.101" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Port</Label>
                        <Input type="number" value={form.customer_display.port || 9100} onChange={(e) => setForm({ ...form, customer_display: { ...form.customer_display!, port: parseInt(e.target.value) || 9100 } })} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saveConfig.isPending}>
              {saveConfig.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {config ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PaymentMethodsTab({ canEdit }: { canEdit: boolean }) {
  const { data: methods, isLoading } = usePosPaymentMethods();
  const deleteMethod = useDeletePaymentMethod();
  const [editDialog, setEditDialog] = useState(false);
  const [editing, setEditing] = useState<PosPaymentMethod | null>(null);

  const handleCreate = () => {
    setEditing(null);
    setEditDialog(true);
  };

  const handleEdit = (method: PosPaymentMethod) => {
    setEditing(method);
    setEditDialog(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this payment method?')) return;
    try {
      await deleteMethod.mutateAsync(id);
      toast.success('Payment method deleted');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <>
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={handleCreate}><Plus className="mr-2 h-4 w-4" /> New Payment Method</Button>
        </div>
      )}

      {isLoading && (
        <div className="py-10 text-center text-muted-foreground">
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        </div>
      )}

      {!isLoading && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Cash Count</TableHead>
                <TableHead>Sort Order</TableHead>
                {canEdit && <TableHead className="w-24">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {methods?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canEdit ? 5 : 4} className="py-12 text-center text-muted-foreground">
                    No payment methods configured yet.
                  </TableCell>
                </TableRow>
              )}
              {methods?.map((m) => (
                <TableRow key={m.id} className="erp-table-row">
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell className="capitalize">{m.type.replace('_', ' ')}</TableCell>
                  <TableCell>{m.is_cash_count ? 'Yes' : 'No'}</TableCell>
                  <TableCell>{m.sort_order}</TableCell>
                  {canEdit && (
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button size="icon-sm" variant="ghost" onClick={() => handleEdit(m)} aria-label="Edit payment method">
                          <Settings className="h-4 w-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => handleDelete(m.id)} aria-label="Delete payment method">
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <PaymentMethodDialog method={editing} open={editDialog} onOpenChange={setEditDialog} />
    </>
  );
}

function PaymentMethodDialog({ method, open, onOpenChange }: { method: PosPaymentMethod | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const saveMethod = useSavePaymentMethod();
  const [form, setForm] = useState<PaymentMethodInput>({ name: '', type: 'cash', is_cash_count: false, sort_order: 0 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveMethod.mutateAsync({ id: method?.id, data: form });
      toast.success(method ? 'Payment method updated' : 'Payment method created');
      onOpenChange(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{method ? 'Edit Payment Method' : 'New Payment Method'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="type">Type</Label>
            <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as PosPaymentMethod['type'] })}>
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="card">Card</SelectItem>
                <SelectItem value="telebirr">Telebirr</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="customer_account">Customer Account</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="cash-count">Include in Cash Count</Label>
            <Switch id="cash-count" checked={form.is_cash_count} onCheckedChange={(checked) => setForm({ ...form, is_cash_count: checked })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sort">Sort Order</Label>
            <Input id="sort" type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) || 0 })} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saveMethod.isPending}>
              {saveMethod.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {method ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoriesTab({ canEdit }: { canEdit: boolean }) {
  const { data: categories, isLoading } = usePosCategories();
  const deleteCategory = useDeletePosCategory();
  const [editDialog, setEditDialog] = useState(false);
  const [editing, setEditing] = useState<PosCategory | null>(null);

  const handleCreate = () => {
    setEditing(null);
    setEditDialog(true);
  };

  const handleEdit = (category: PosCategory) => {
    setEditing(category);
    setEditDialog(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this category?')) return;
    try {
      await deleteCategory.mutateAsync(id);
      toast.success('Category deleted');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <>
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={handleCreate}><Plus className="mr-2 h-4 w-4" /> New Category</Button>
        </div>
      )}

      {isLoading && (
        <div className="py-10 text-center text-muted-foreground">
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        </div>
      )}

      {!isLoading && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Parent</TableHead>
                <TableHead>Color</TableHead>
                <TableHead>Sort Order</TableHead>
                {canEdit && <TableHead className="w-24">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canEdit ? 5 : 4} className="py-12 text-center text-muted-foreground">
                    No categories configured yet.
                  </TableCell>
                </TableRow>
              )}
              {categories?.map((c) => (
                <TableRow key={c.id} className="erp-table-row">
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.parent_id || '—'}</TableCell>
                  <TableCell>
                    {c.color && <div className="w-6 h-6 rounded border" style={{ backgroundColor: c.color }} />}
                  </TableCell>
                  <TableCell>{c.sort_order}</TableCell>
                  {canEdit && (
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button size="icon-sm" variant="ghost" onClick={() => handleEdit(c)} aria-label="Edit category">
                          <Settings className="h-4 w-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => handleDelete(c.id)} aria-label="Delete category">
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CategoryDialog category={editing} open={editDialog} onOpenChange={setEditDialog} />
    </>
  );
}

function CategoryDialog({ category, open, onOpenChange }: { category: PosCategory | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const saveCategory = useSavePosCategory();
  const [form, setForm] = useState<PosCategoryInput>({ name: '', parent_id: undefined, color: undefined, sort_order: 0 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveCategory.mutateAsync({ id: category?.id, data: form });
      toast.success(category ? 'Category updated' : 'Category created');
      onOpenChange(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? 'Edit Category' : 'New Category'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="color">Color</Label>
            <Input id="color" type="color" value={form.color || '#3b82f6'} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sort">Sort Order</Label>
            <Input id="sort" type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) || 0 })} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saveCategory.isPending}>
              {saveCategory.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {category ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FloorsTab({ canEdit: _canEdit }: { canEdit: boolean }) {
  const { isLoading } = usePosFloors();

  return (
    <>
      {isLoading && (
        <div className="py-10 text-center text-muted-foreground">
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        </div>
      )}

      {!isLoading && (
        <div className="text-center py-12 text-muted-foreground">
          <p>Floor plan management coming soon.</p>
          <p className="text-sm mt-2">Configure dining floors and table layouts for restaurant mode terminals.</p>
        </div>
      )}
    </>
  );
}
