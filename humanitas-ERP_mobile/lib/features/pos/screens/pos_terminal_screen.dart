import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/printing/print_format.dart';
import '../../../core/providers/auth_provider.dart';
import '../../../core/providers/providers.dart';
import '../models/pos_models.dart';
import '../providers/pos_providers.dart';
import '../repositories/pos_repository.dart';
import '../widgets/pos_mor_pending.dart';
import '../widgets/pin_pad_dialog.dart';
import '../../products/models/product_models.dart';
import '../../products/providers/products_providers.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../invoicing/repositories/invoicing_repository.dart';
import '../../invoicing/providers/invoicing_providers.dart';
import '../../invoicing/models/invoicing_models.dart';

/// POS Terminal screen - main touch-optimized interface for selling products.
class PosTerminalScreen extends ConsumerStatefulWidget {
  const PosTerminalScreen({super.key});

  @override
  ConsumerState<PosTerminalScreen> createState() => _PosTerminalScreenState();
}

class _PosTerminalScreenState extends ConsumerState<PosTerminalScreen> {
  String? _selectedCategoryId;
  String _searchQuery = '';
  final _cartNotifier = CartNotifier();

  @override
  void dispose() {
    _cartNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('pos') || !auth.hasPermission('view_pos_orders')) {
      return Scaffold(
        appBar: AppBar(title: const Text('POS Terminal')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final sessionAsync = ref.watch(currentSessionProvider);

    return sessionAsync.when(
      data: (session) {
        if (session == null) {
          return _buildNoSessionView();
        }
        if (session.state != 'opened') {
          return _buildSessionNotOpenView(session);
        }
        return _buildTerminalView(session);
      },
      loading: () => Scaffold(
        appBar: AppBar(title: const Text('POS Terminal')),
        body: const Center(child: CircularProgressIndicator()),
      ),
      error: (err, _) => Scaffold(
        appBar: AppBar(title: const Text('POS Terminal')),
        body: Center(child: Text('Error: $err')),
      ),
    );
  }

  Widget _buildNoSessionView() {
    return Scaffold(
      appBar: AppBar(title: const Text('POS Terminal')),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.point_of_sale, size: 80, color: Theme.of(context).colorScheme.outline),
            const SizedBox(height: 16),
            const Text('No active POS session', style: TextStyle(fontSize: 18)),
            const SizedBox(height: 8),
            const Text('Open a register to start selling'),
            const SizedBox(height: 24),
            ElevatedButton.icon(
              onPressed: () => _showOpenSessionDialog(context),
              icon: const Icon(Icons.login),
              label: const Text('Open Register'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSessionNotOpenView(PosSession session) {
    return Scaffold(
      appBar: AppBar(title: const Text('POS Terminal')),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.block, size: 80, color: Theme.of(context).colorScheme.tertiary),
            const SizedBox(height: 16),
            Text('Session ${session.stateLabel}', style: const TextStyle(fontSize: 18)),
            const SizedBox(height: 8),
            const Text('This session is not ready for sales'),
          ],
        ),
      ),
    );
  }

  Widget _buildTerminalView(PosSession session) {
    final categoriesAsync = ref.watch(posCategoriesProvider);
    final productQuery = ProductQuery(
      q: _searchQuery,
      limit: 50,
      kind: 'sellable',
      pos: 'available',
    );
    final productsAsync = ref.watch(productListProvider(productQuery));

    return Scaffold(
      appBar: AppBar(
        title: Text('POS - ${session.configName}'),
        actions: [
          PosMorPendingButton(sessionId: session.id, configId: session.configId),
          IconButton(
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: _scanProduct,
            tooltip: 'Scan a product barcode or QR code',
          ),
          IconButton(
            icon: const Icon(Icons.person),
            onPressed: () => _showCustomerPicker(context),
            tooltip: 'Select Customer',
          ),
          if (_cartNotifier.value.customerId != null && ref.read(authProvider).hasPermission('register_invoice_payments'))
            IconButton(
              icon: const Icon(Icons.receipt_long),
              onPressed: () => _showSettleInvoices(context),
              tooltip: 'Settle open invoices',
            ),
          if (ref.read(authProvider).hasPermission('switch_pos_user'))
            IconButton(
              icon: const Icon(Icons.swap_horiz),
              onPressed: () => _switchUser(session),
              tooltip: 'Switch Cashier',
            ),
          IconButton(
            icon: const Icon(Icons.pin),
            onPressed: _setMyPin,
            tooltip: 'My POS PIN',
          ),
          IconButton(
            icon: const Icon(Icons.settings),
            onPressed: () {
              // Navigate to POS settings
            },
            tooltip: 'Settings',
          ),
        ],
      ),
      body: Column(
        children: [
          // Category chips
          categoriesAsync.when(
            data: (categories) => _buildCategoryChips(categories),
            loading: () => const SizedBox(height: 48),
            error: (_, _) => const SizedBox.shrink(),
          ),
          // Search bar
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: TextField(
              decoration: const InputDecoration(
                hintText: 'Search products...',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(),
              ),
              onChanged: (value) => setState(() => _searchQuery = value),
            ),
          ),
          // Product grid
          Expanded(
            child: productsAsync.when(
              data: (page) => _buildProductGrid(page.items),
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Center(child: Text('Error: $err')),
            ),
          ),
          // Cart summary bar
          _buildCartSummaryBar(session),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _showCartSheet(context),
        tooltip: 'View Cart',
        child: const Icon(Icons.shopping_cart),
      ),
    );
  }

  /// The cashier's own PIN, used later to take over a terminal.
  Future<void> _setMyPin() async {
    final pin = await showPinPadDialog(context, title: 'My POS PIN (4-6 digits)');
    if (pin == null || !mounted) return;
    try {
      await ref.read(posRepositoryProvider).setPin(pin);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Your POS PIN is saved')));
    } on PosApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: Theme.of(context).colorScheme.error));
    }
  }

  Future<void> _switchUser(PosSession session) async {
    final repo = ref.read(posRepositoryProvider);
    List<Map<String, dynamic>> people;
    try {
      people = await repo.cashiers();
    } on PosApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: Theme.of(context).colorScheme.error));
      return;
    }
    if (!mounted) return;
    if (people.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No cashier has set a POS PIN yet')));
      return;
    }
    final userId = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Who is taking over?'),
        children: [
          for (final p in people)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(ctx, p['id']?.toString()),
              child: Text(p['full_name']?.toString() ?? ''),
            ),
        ],
      ),
    );
    if (userId == null || !mounted) return;
    final pin = await showPinPadDialog(context, title: 'Their PIN');
    if (pin == null || !mounted) return;
    try {
      final result = await repo.switchUser(session.id, userId: userId, pin: pin);
      if (!mounted) return;
      final userName = result['user']?['full_name'] ?? 'User';

      final accessToken = result['access_token']?.toString();
      final refreshToken = result['refresh_token']?.toString();
      final storage = ref.read(secureStorageProvider);
      if (accessToken != null) await storage.saveAccessToken(accessToken);
      if (refreshToken != null) await storage.saveRefreshToken(refreshToken);
      await ref.read(authProvider.notifier).checkAuthStatus();

      ref.invalidate(currentSessionProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Switched to $userName')),
      );
    } on PosApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message), backgroundColor: Theme.of(context).colorScheme.error),
      );
    }
  }

  /// Camera scan: finds the product by barcode, item code or SKU (as the web terminal does) and adds it.
  Future<void> _scanProduct() async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan a product')),
    );
    if (code == null || !mounted) return;
    try {
      final product = await ref.read(productsRepositoryProvider).lookup(code);
      if (!mounted) return;
      if (product == null) {
        if (!mounted) return;
        final auth = ref.read(authProvider);
        if (auth.hasPermission('create_products')) {
          _showQuickCreateProduct(context, barcode: code);
        } else {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Not found: $code')));
        }
        return;
      }
      if (!product.canBeSold || !product.availableInPos) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text('${product.name} is not sold in the Point of Sale. Turn on "Available in Point of Sale" on the product.')));
        return;
      }
      _cartNotifier.addProduct(product);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Added ${product.name}'), duration: const Duration(seconds: 1)),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Widget _buildCategoryChips(List<PosCategory> categories) {
    return SizedBox(
      height: 48,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        children: [
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: const Text('All'),
              selected: _selectedCategoryId == null,
              onSelected: (_) => setState(() => _selectedCategoryId = null),
            ),
          ),
          ...categories.map((cat) => Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(cat.name),
                  selected: _selectedCategoryId == cat.id,
                  onSelected: (_) => setState(() => _selectedCategoryId = cat.id),
                ),
              )),
        ],
      ),
    );
  }

  Widget _buildProductGrid(List<Product> products) {
    if (products.isEmpty) {
      final auth = ref.read(authProvider);
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.inventory_2_outlined, size: 48, color: Colors.grey),
            const SizedBox(height: 8),
            const Text('No products found'),
            if (auth.hasPermission('create_products')) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => _showQuickCreateProduct(context),
                icon: const Icon(Icons.add, size: 16),
                label: const Text('Create Product'),
              ),
            ],
          ],
        ),
      );
    }

    return GridView.builder(
      padding: const EdgeInsets.all(16),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        childAspectRatio: 0.75,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
      ),
      itemCount: products.length,
      itemBuilder: (context, i) => _ProductCard(
        product: products[i],
        onTap: () => _cartNotifier.addProduct(products[i]),
      ),
    );
  }

  Widget _buildCartSummaryBar(PosSession session) {
    return ValueListenableBuilder<CartState>(
      valueListenable: _cartNotifier,
      builder: (context, cart, _) {
        final fmt = NumberFormat.currency(symbol: 'Birr ');
        return Container(
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.1),
                blurRadius: 4,
                offset: const Offset(0, -2),
              ),
            ],
          ),
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('Items: ${cart.lines.length}',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    Text('Total: ${fmt.format(cart.total)}',
                        style: Theme.of(context).textTheme.titleLarge),
                  ],
                ),
              ),
              ElevatedButton(
                onPressed: cart.lines.isEmpty ? null : () => _showPaymentSheet(context, session),
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                ),
                child: const Text('Pay', style: TextStyle(fontSize: 18)),
              ),
            ],
          ),
        );
      },
    );
  }

  void _showOpenSessionDialog(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _OpenSessionSheet(
        onOpened: () {
          Navigator.pop(ctx);
          ref.invalidate(currentSessionProvider);
        },
      ),
    );
  }

  void _showCustomerPicker(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _CustomerPickerSheet(
        cartNotifier: _cartNotifier,
        canCreate: ref.read(authProvider).hasPermission('create_customers_while_selling'),
        repo: ref.read(posRepositoryProvider),
      ),
    );
  }

  void _showCartSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => _CartSheet(cartNotifier: _cartNotifier),
    );
  }

  void _showQuickCreateProduct(BuildContext context, {String? barcode}) {
    final nameCtrl = TextEditingController();
    final priceCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Product'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              autofocus: true,
              decoration: const InputDecoration(labelText: 'Product Name'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: priceCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Sales Price (ETB)'),
            ),
            if (barcode != null) ...[
              const SizedBox(height: 8),
              Text('Barcode: $barcode', style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
            ],
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              if (nameCtrl.text.trim().isEmpty) return;
              try {
                final repo = ref.read(productsRepositoryProvider);
                final input = {
                  'name': nameCtrl.text.trim(),
                  'can_be_sold': true,
                  'available_in_pos': true,
                  if (priceCtrl.text.isNotEmpty) 'sales_price': double.tryParse(priceCtrl.text) ?? 0,
                  if (barcode != null) 'barcodes': [{'barcode': barcode, 'is_primary': true}],
                };
                final product = await repo.createProduct(input);
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                _cartNotifier.addProduct(product);
                if (!mounted) return;
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Created: ${product.name}')));
              } catch (e) {
                if (!ctx.mounted) return;
                ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text('$e')));
              }
            },
            child: const Text('Create & Add'),
          ),
        ],
      ),
    );
  }

  void _showSettleInvoices(BuildContext context) {
    final customerId = _cartNotifier.value.customerId;
    final customerName = _cartNotifier.value.customerName ?? 'Customer';
    if (customerId == null) return;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _SettleInvoicesSheet(
        customerId: customerId,
        customerName: customerName,
      ),
    );
  }

  void _showPaymentSheet(BuildContext context, PosSession session) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => _PaymentSheet(
        cartNotifier: _cartNotifier,
        session: session,
        onComplete: () {
          _cartNotifier.clear();
          ref.invalidate(currentSessionProvider);
          Navigator.pop(context);
        },
      ),
    );
  }
}

// ── Product Card ─────────────────────────────────────────────────────────────

class _ProductCard extends StatelessWidget {
  final Product product;
  final VoidCallback onTap;

  const _ProductCard({required this.product, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Container(
                color: Theme.of(context).colorScheme.surfaceContainerHighest,
                child: product.imageUrl != null
                    ? Image.network(product.imageUrl!, fit: BoxFit.cover)
                    : const Icon(Icons.inventory_2, size: 48),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    product.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  SizedBox(height: 4),
                  Text(
                    fmt.format(product.salesPrice),
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Cart Sheet ───────────────────────────────────────────────────────────────

class _CartSheet extends StatelessWidget {
  final CartNotifier cartNotifier;

  const _CartSheet({required this.cartNotifier});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<CartState>(
      valueListenable: cartNotifier,
      builder: (context, cart, _) {
        return DraggableScrollableSheet(
          initialChildSize: 0.7,
          minChildSize: 0.5,
          maxChildSize: 0.95,
          expand: false,
          builder: (context, scrollController) {
            return Container(
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
              ),
              child: Column(
                children: [
                  Container(
                    margin: const EdgeInsets.symmetric(vertical: 12),
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.outlineVariant,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text('Cart (${cart.lines.length} items)',
                        style: Theme.of(context).textTheme.titleLarge),
                  ),
                  const Divider(height: 1),
                  if (cart.lines.isEmpty)
                    const Expanded(
                      child: Center(child: Text('Your cart is empty')),
                    )
                  else
                    Expanded(
                      child: ListView.builder(
                        controller: scrollController,
                        itemCount: cart.lines.length,
                        itemBuilder: (context, i) => _CartLineItem(
                          line: cart.lines[i],
                          onUpdateQty: (qty) => cartNotifier.updateQuantity(i, qty),
                          onRemove: () => cartNotifier.removeItem(i),
                        ),
                      ),
                    ),
                  const Divider(height: 1),
                  _CartSummary(cart: cart),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

class _CartLineItem extends StatelessWidget {
  final CartLine line;
  final ValueChanged<double> onUpdateQty;
  final VoidCallback onRemove;

  const _CartLineItem({
    required this.line,
    required this.onUpdateQty,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    return Dismissible(
      key: Key(line.productId),
      background: Container(color: Theme.of(context).colorScheme.error, child: Icon(Icons.delete, color: Theme.of(context).colorScheme.onError)),
      onDismissed: (_) => onRemove(),
      child: ListTile(
        title: Text(line.productName),
        subtitle: Text('${fmt.format(line.unitPrice)} × ${line.quantity}'),
        trailing: Text(fmt.format(line.lineTotal),
            style: const TextStyle(fontWeight: FontWeight.bold)),
        onTap: () {
          // Show quantity editor
          showDialog(
            context: context,
            builder: (context) => _QtyEditorDialog(
              initialQty: line.quantity,
              onConfirm: onUpdateQty,
            ),
          );
        },
      ),
    );
  }
}

class _QtyEditorDialog extends StatefulWidget {
  final double initialQty;
  final ValueChanged<double> onConfirm;

  const _QtyEditorDialog({required this.initialQty, required this.onConfirm});

  @override
  State<_QtyEditorDialog> createState() => _QtyEditorDialogState();
}

class _QtyEditorDialogState extends State<_QtyEditorDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialQty.toString());
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Edit Quantity'),
      content: TextField(
        controller: _controller,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        autofocus: true,
        decoration: const InputDecoration(labelText: 'Quantity'),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: () {
            final qty = double.tryParse(_controller.text) ?? widget.initialQty;
            widget.onConfirm(qty);
            Navigator.pop(context);
          },
          child: const Text('OK'),
        ),
      ],
    );
  }
}

class _CartSummary extends StatelessWidget {
  final CartState cart;

  const _CartSummary({required this.cart});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Subtotal:', style: TextStyle(fontSize: 16)),
              Text(fmt.format(cart.subtotal), style: const TextStyle(fontSize: 16)),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Tax (est.):', style: TextStyle(fontSize: 16)),
              Text('~${fmt.format(cart.tax)}', style: const TextStyle(fontSize: 16)),
            ],
          ),
          const Divider(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Total:',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              Text(fmt.format(cart.total),
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            ],
          ),
        ],
      ),
    );
  }
}

// ── Payment Sheet ────────────────────────────────────────────────────────────

class _PaymentSheet extends ConsumerStatefulWidget {
  final CartNotifier cartNotifier;
  final PosSession session;
  final VoidCallback onComplete;

  const _PaymentSheet({
    required this.cartNotifier,
    required this.session,
    required this.onComplete,
  });

  @override
  ConsumerState<_PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends ConsumerState<_PaymentSheet> {
  String? _selectedMethodId;
  final _amountController = TextEditingController();
  Map<String, dynamic>? _gatewayTx;
  bool _gatewayLoading = false;

  @override
  void dispose() {
    _amountController.dispose();
    _refController.dispose();
    super.dispose();
  }

  PosPaymentMethod? get _selectedMethod {
    final methods = ref.read(posPaymentMethodsProvider).valueOrNull;
    if (methods == null || _selectedMethodId == null) return null;
    return methods.where((m) => m.id == _selectedMethodId).firstOrNull;
  }

  String get _txStatus => _gatewayTx?['status']?.toString() ?? '';
  final _refController = TextEditingController();

  /// Telebirr: the customer pays the merchant short code in the Telebirr app; card: the amount is
  /// charged on the terminal. Either way the cashier records the reference from the confirmation.
  Future<void> _startGateway() async {
    final m = _selectedMethod;
    if (m == null) return;
    setState(() => _gatewayLoading = true);
    try {
      final repo = ref.read(posRepositoryProvider);
      final amount = widget.cartNotifier.value.total;
      final tx = m.type == 'card'
          ? await repo.initiateCardTerminalPayment(paymentMethodId: m.id, amount: amount)
          : await repo.initiateTelebirrPayment(paymentMethodId: m.id, amount: amount);
      if (!mounted) return;
      _refController.clear();
      setState(() { _gatewayTx = tx; _gatewayLoading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _gatewayLoading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _recordGateway() async {
    final txId = _gatewayTx?['id']?.toString();
    final refText = _refController.text.trim();
    if (txId == null || refText.length < 4) return;
    setState(() => _gatewayLoading = true);
    try {
      final tx = await ref.read(posRepositoryProvider).confirmGatewayPayment(txId, gatewayRef: refText);
      if (!mounted) return;
      setState(() { _gatewayTx = tx; _gatewayLoading = false; });
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Payment recorded')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _gatewayLoading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _cancelGateway() async {
    final txId = _gatewayTx?['id']?.toString();
    if (txId == null) return;
    try {
      final tx = await ref.read(posRepositoryProvider).cancelGatewayPayment(txId);
      if (!mounted) return;
      setState(() => _gatewayTx = tx);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final methodsAsync = ref.watch(posPaymentMethodsProvider);
    final theme = Theme.of(context);
    final fmt = NumberFormat.currency(symbol: 'Birr ');

    return Container(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('Payment', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 24),
          ValueListenableBuilder<CartState>(
            valueListenable: widget.cartNotifier,
            builder: (context, cart, _) {
              return Text('Total: ${fmt.format(cart.total)}',
                  style: theme.textTheme.titleLarge);
            },
          ),
          const SizedBox(height: 24),
          methodsAsync.when(
            data: (methods) => Wrap(
              spacing: 8,
              runSpacing: 8,
              children: methods
                  .where((m) => m.isActive)
                  .map((m) => ChoiceChip(
                        label: Text(m.name),
                        selected: _selectedMethodId == m.id,
                        onSelected: (_) => setState(() {
                          if (_selectedMethodId != m.id) _gatewayTx = null;
                          _selectedMethodId = m.id;
                        }),
                      ))
                  .toList(),
            ),
            loading: () => const CircularProgressIndicator(),
            error: (err, _) => Text('Error: $err'),
          ),

          // Telebirr and card payments, recorded with their reference
          if (_selectedMethod?.type == 'telebirr' || _selectedMethod?.type == 'card') ...[
            const SizedBox(height: 16),
            if (_gatewayTx == null || _txStatus == 'cancelled' || _txStatus == 'expired' || _txStatus == 'failed')
              Column(children: [
                Icon(_selectedMethod?.type == 'card' ? Icons.credit_card : Icons.smartphone, size: 40, color: theme.colorScheme.primary),
                const SizedBox(height: 8),
                Text(
                  _selectedMethod?.type == 'card'
                      ? 'Charge ${fmt.format(widget.cartNotifier.value.total)} on the card terminal.'
                      : 'The customer pays ${fmt.format(widget.cartNotifier.value.total)}'
                          '${(_selectedMethod?.gatewayConfig?['short_code'] ?? '').toString().isNotEmpty ? ' to merchant short code ${_selectedMethod!.gatewayConfig!['short_code']}' : ''}'
                          ' in the Telebirr app.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 13),
                ),
                if (_txStatus == 'expired')
                  Text('The last one expired; start again.', style: TextStyle(color: theme.colorScheme.tertiary, fontSize: 12)),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: _gatewayLoading ? null : _startGateway,
                    child: _gatewayLoading
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : Text(_selectedMethod?.type == 'card' ? 'Start card payment' : 'Start Telebirr payment'),
                  ),
                ),
              ])
            else if (_txStatus == 'confirmed')
              Column(children: [
                Icon(Icons.check_circle, size: 40, color: theme.colorScheme.primary),
                const SizedBox(height: 8),
                const Text('Payment recorded', style: TextStyle(fontWeight: FontWeight.bold)),
                if (_gatewayTx?['gateway_ref'] != null)
                  Text('Ref: ${_gatewayTx!['gateway_ref']}', style: const TextStyle(fontSize: 12, fontFamily: 'monospace')),
              ])
            else ...[
              Text(
                _selectedMethod?.type == 'card'
                    ? 'When the terminal approves the card, type the approval code from its slip.'
                    : "When the customer's Telebirr confirmation shows the payment, type its transaction ID.",
                style: const TextStyle(fontSize: 12),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _refController,
                decoration: InputDecoration(
                  labelText: _selectedMethod?.type == 'card' ? 'Approval code' : 'Telebirr transaction ID',
                  border: const OutlineInputBorder(),
                ),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: ElevatedButton(
                  onPressed: _gatewayLoading || _refController.text.trim().length < 4 ? null : _recordGateway,
                  child: const Text('Record payment'),
                )),
                const SizedBox(width: 8),
                IconButton(
                  tooltip: 'Cancel this payment',
                  onPressed: _cancelGateway,
                  icon: const Icon(Icons.close),
                ),
              ]),
            ],
          ],

          const SizedBox(height: 24),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  onPressed: _selectedMethodId == null ? null : _processPayment,
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                  child: const Text('Complete Payment'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _processPayment() async {
    if (_selectedMethodId == null) return;

    final cart = widget.cartNotifier.value;
    final orderData = {
      'session_id': widget.session.id,
      'config_id': widget.session.configId,
      'order_type': cart.orderType,
      'customer_id': cart.customerId,
      'lines': cart.lines.map((line) => ({
        'product_id': line.productId,
        'product_name': line.productName,
        'quantity': line.quantity.toString(),
        'unit_price': line.unitPrice.toString(),
        'discount_percent': line.discountPercent.toString(),
      })).toList(),
      'payments': [
        {
          'payment_method_id': _selectedMethodId,
          'amount': cart.total.toString(),
        }
      ],
    };

    try {
      final order = await ref.read(posRepositoryProvider).createOrder(orderData);
      if (!mounted) return;
      final fmt = NumberFormat.currency(symbol: 'Birr ');
      final serverTotal = double.tryParse(order.amountTotal) ?? 0;
      final serverTax = double.tryParse(order.amountTax) ?? 0;

      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('Order ${order.name}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Total: ${fmt.format(serverTotal)}',
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              Text('Tax: ${fmt.format(serverTax)}'),
              const SizedBox(height: 8),
              if (order.invoiceStatus == 'failed')
                Text('Invoice: ${order.invoiceError ?? "Failed"}',
                    style: TextStyle(color: Theme.of(ctx).colorScheme.error)),
              if (order.stockStatus == 'failed')
                Text('Stock: ${order.stockError ?? "Failed"}',
                    style: TextStyle(color: Theme.of(ctx).colorScheme.error)),
              if (order.invoiceStatus == 'pending' || order.stockStatus == 'pending')
                Text('Processing invoice/stock...',
                    style: TextStyle(color: Theme.of(ctx).colorScheme.tertiary)),
              if (order.invoiceStatus == 'done' && (order.stockStatus == 'done' || order.stockStatus == 'na'))
                Text('All done', style: TextStyle(color: Theme.of(ctx).colorScheme.primary)),
              if (order.hasIrn) Text('IRN: ${order.irn}', style: Theme.of(ctx).textTheme.bodySmall),
              if (!order.receiptReady)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    'Waiting for MoR: ${order.morLabel ?? 'registration pending'}. '
                    'The final receipt is printed once MoR gives the IRN; you can go on selling '
                    '(the sale stays under Receipts waiting for MoR).',
                    style: TextStyle(color: Theme.of(ctx).colorScheme.tertiary),
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () async {
                final done = await shareFinalPosReceipt(ctx, ref, order.id, widget.session.configId);
                if (!done) ref.invalidate(posMorPendingProvider(widget.session.id));
              },
              child: Text(order.receiptReady ? 'Share Receipt' : 'Try the receipt again'),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      widget.onComplete();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }
}

// ── Cart State & Notifier ────────────────────────────────────────────────────

class CartLine {
  final String productId;
  final String productName;
  final String? sku;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;

  CartLine({
    required this.productId,
    required this.productName,
    this.sku,
    this.quantity = 1,
    required this.unitPrice,
    this.discountPercent = 0,
    this.taxCode,
  });

  double get lineTotal => quantity * unitPrice * (1 - discountPercent / 100);

  CartLine copyWith({
    double? quantity,
    double? unitPrice,
    double? discountPercent,
  }) =>
      CartLine(
        productId: productId,
        productName: productName,
        sku: sku,
        quantity: quantity ?? this.quantity,
        unitPrice: unitPrice ?? this.unitPrice,
        discountPercent: discountPercent ?? this.discountPercent,
        taxCode: taxCode,
      );
}

class CartState {
  final List<CartLine> lines;
  final String? customerId;
  final String? customerName;
  final String orderType;

  const CartState({
    this.lines = const [],
    this.customerId,
    this.customerName,
    this.orderType = 'takeaway',
  });

  double get subtotal => lines.fold(0.0, (sum, line) => sum + line.lineTotal);
  // Local estimate only — the receipt and payment use the server's totals
  double get taxEstimate {
    double t = 0;
    for (final line in lines) {
      final taxable = line.lineTotal;
      if (line.taxCode == 'VAT15') {
        t += taxable * 0.15;
      } else if (line.taxCode == 'TOT2') {
        t += taxable * 0.02;
      } else if (line.taxCode == 'TOT10') {
        t += taxable * 0.10;
      }
    }
    return t;
  }
  double get tax => taxEstimate;
  double get total => subtotal + tax;

  CartState copyWith({
    List<CartLine>? lines,
    String? customerId,
    String? customerName,
    String? orderType,
  }) =>
      CartState(
        lines: lines ?? this.lines,
        customerId: customerId ?? this.customerId,
        customerName: customerName ?? this.customerName,
        orderType: orderType ?? this.orderType,
      );
}

class CartNotifier extends ValueNotifier<CartState> {
  CartNotifier() : super(const CartState());

  void addProduct(Product product) {
    final existingIndex = value.lines.indexWhere((l) => l.productId == product.id);
    if (existingIndex >= 0) {
      updateQuantity(existingIndex, value.lines[existingIndex].quantity + 1);
    } else {
      value = value.copyWith(
        lines: [
          ...value.lines,
          CartLine(
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            unitPrice: product.salesPrice,
            taxCode: product.taxCode,
          ),
        ],
      );
    }
  }

  void updateQuantity(int index, double qty) {
    final lines = List<CartLine>.from(value.lines);
    lines[index] = lines[index].copyWith(quantity: qty);
    value = value.copyWith(lines: lines);
  }

  void removeItem(int index) {
    final lines = List<CartLine>.from(value.lines)..removeAt(index);
    value = value.copyWith(lines: lines);
  }

  void setCustomer(String? id, String? name) {
    value = value.copyWith(customerId: id, customerName: name);
  }

  void setOrderType(String type) {
    value = value.copyWith(orderType: type);
  }

  void clear() {
    value = const CartState();
  }
}

// ── Open Session Sheet ──────────────────────────────────────────────────────

class _OpenSessionSheet extends ConsumerStatefulWidget {
  final VoidCallback onOpened;
  const _OpenSessionSheet({required this.onOpened});

  @override
  ConsumerState<_OpenSessionSheet> createState() => _OpenSessionSheetState();
}

class _OpenSessionSheetState extends ConsumerState<_OpenSessionSheet> {
  String? _selectedConfigId;
  final _balanceController = TextEditingController(text: '0');
  final _notesController = TextEditingController();
  List<_DenomEntry> _denoms = [];
  bool _busy = false;

  @override
  void dispose() {
    _balanceController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  void _loadDenominations() {
    final denomsAsync = ref.read(posDenominationsProvider('ETB'));
    denomsAsync.whenData((denoms) {
      if (mounted) {
        setState(() {
          _denoms = denoms.map((d) => _DenomEntry(label: d.label, value: d.value)).toList();
        });
      }
    });
  }

  void _recalcBalance() {
    final total = _denoms.fold(0.0, (sum, d) => sum + d.value * d.count);
    _balanceController.text = total.toStringAsFixed(2);
  }

  Future<void> _open() async {
    if (_selectedConfigId == null) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final data = <String, dynamic>{
        'config_id': _selectedConfigId,
        'opening_balance': double.tryParse(_balanceController.text) ?? 0,
        'opening_notes': _notesController.text.trim().isEmpty ? null : _notesController.text.trim(),
      };
      if (_denoms.any((d) => d.count > 0)) {
        data['opening_denominations'] = _denoms.where((d) => d.count > 0).map((d) => {'label': d.label, 'value': d.value, 'count': d.count}).toList();
      }
      await ref.read(posRepositoryProvider).openSession(data);
      widget.onOpened();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final configsAsync = ref.watch(posConfigsProvider);

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Container(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Open Register', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 16),
            configsAsync.when(
              data: (configs) {
                final active = configs.where((c) => c.isActive).toList();
                return DropdownButtonFormField<String>(
                  initialValue: _selectedConfigId,
                  decoration: const InputDecoration(labelText: 'Terminal'),
                  items: active.map((c) => DropdownMenuItem(value: c.id, child: Text(c.name))).toList(),
                  onChanged: (v) {
                    setState(() => _selectedConfigId = v);
                    _loadDenominations();
                  },
                );
              },
              loading: () => const CircularProgressIndicator(),
              error: (err, _) => Text('Error: $err'),
            ),
            SizedBox(height: 16),
            if (_denoms.isNotEmpty) ...[
              Text('Cash count', style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 250),
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: _denoms.length,
                  itemBuilder: (_, i) {
                    final d = _denoms[i];
                    return Row(children: [
                      SizedBox(width: 80, child: Text(d.label)),
                      Expanded(
                        child: TextField(
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(isDense: true, hintText: '0'),
                          onChanged: (v) {
                            d.count = int.tryParse(v) ?? 0;
                            _recalcBalance();
                            setState(() {});
                          },
                        ),
                      ),
                      SizedBox(width: 80, child: Text(money(d.subtotal), textAlign: TextAlign.right)),
                    ]);
                  },
                ),
              ),
              const SizedBox(height: 8),
            ],
            TextField(
              controller: _balanceController,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Opening Balance'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _notesController,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Notes (optional)'),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _selectedConfigId == null || _busy ? null : _open,
              child: _busy ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Open Session'),
            ),
          ],
        ),
      ),
    );
  }
}

class _DenomEntry {
  final String label;
  final double value;
  int count = 0;
  _DenomEntry({required this.label, required this.value});
  double get subtotal => value * count;
}

// ── Customer Picker Sheet ───────────────────────────────────────────────────

class _CustomerPickerSheet extends StatefulWidget {
  final CartNotifier cartNotifier;
  final bool canCreate;
  final PosRepository repo;
  const _CustomerPickerSheet({required this.cartNotifier, required this.canCreate, required this.repo});

  @override
  State<_CustomerPickerSheet> createState() => _CustomerPickerSheetState();
}

class _CustomerPickerSheetState extends State<_CustomerPickerSheet> {
  final _searchController = TextEditingController();
  List<Map<String, dynamic>> _results = [];
  bool _searching = false;
  bool _showCreate = false;
  final _nameCtrl = TextEditingController();
  final _tinCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    _nameCtrl.dispose();
    _tinCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    if (q.trim().isEmpty) {
      setState(() => _results = []);
      return;
    }
    setState(() => _searching = true);
    try {
      final results = await widget.repo.searchCustomers(q);
      if (mounted) setState(() => _results = results);
    } catch (_) {
      // Keep existing results
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _createCustomer() async {
    final name = _nameCtrl.text.trim();
    if (name.isEmpty) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      final c = await widget.repo.createCustomer({
        'name': name,
        if (_tinCtrl.text.trim().isNotEmpty) 'tin': _tinCtrl.text.trim(),
        if (_phoneCtrl.text.trim().isNotEmpty) 'phone': _phoneCtrl.text.trim(),
      });
      widget.cartNotifier.setCustomer(c['id']?.toString(), c['name']?.toString());
      if (mounted) Navigator.pop(context);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Container(
        padding: const EdgeInsets.all(16),
        constraints: const BoxConstraints(maxHeight: 500),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(children: [
              Expanded(child: Text('Select Customer', style: Theme.of(context).textTheme.titleMedium)),
              TextButton(
                onPressed: () {
                  widget.cartNotifier.setCustomer(null, null);
                  Navigator.pop(context);
                },
                child: const Text('Clear'),
              ),
            ]),
            TextField(
              controller: _searchController,
              decoration: const InputDecoration(hintText: 'Search customers...', prefixIcon: Icon(Icons.search), isDense: true),
              onChanged: _search,
            ),
            if (_searching) const Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator()),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final c in _results)
                    ListTile(
                      title: Text(c['name']?.toString() ?? ''),
                      subtitle: Text([if (c['tin'] != null) 'TIN: ${c['tin']}', if (c['phone'] != null) c['phone']].join(' · ')),
                      onTap: () {
                        widget.cartNotifier.setCustomer(c['id']?.toString(), c['name']?.toString());
                        Navigator.pop(context);
                      },
                    ),
                  if (widget.canCreate && !_showCreate)
                    ListTile(
                      leading: const Icon(Icons.add),
                      title: const Text('Create Customer'),
                      onTap: () => setState(() => _showCreate = true),
                    ),
                ],
              ),
            ),
            if (_showCreate) ...[
              const Divider(),
              TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Name', isDense: true)),
              const SizedBox(height: 4),
              TextField(controller: _tinCtrl, decoration: const InputDecoration(labelText: 'TIN (optional)', isDense: true)),
              const SizedBox(height: 4),
              TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Phone (optional)', isDense: true)),
              const SizedBox(height: 8),
              ElevatedButton(onPressed: _createCustomer, child: const Text('Create')),
            ],
          ],
        ),
      ),
    );
  }
}

// ── Settle Open Invoices Sheet ──────────────────────────────────────────────

const _posToInvoicingMode = <String, String>{
  'cash': 'CASH',
  'card': 'Card',
  'telebirr': 'Telebirr',
  'bank_transfer': 'Local Bank Transfer',
  'customer_account': 'Store Credit',
  'other': 'CASH',
};

class _SettleInvoicesSheet extends ConsumerStatefulWidget {
  final String customerId;
  final String customerName;

  const _SettleInvoicesSheet({required this.customerId, required this.customerName});

  @override
  ConsumerState<_SettleInvoicesSheet> createState() => _SettleInvoicesSheetState();
}

class _SettleInvoicesSheetState extends ConsumerState<_SettleInvoicesSheet> {
  List<InvoiceRow> _invoices = [];
  bool _loading = true;
  InvoiceRow? _selected;
  final _amountCtrl = TextEditingController();
  String? _selectedMethodId;
  bool _paying = false;
  final _fmt = NumberFormat('#,##0.00');

  @override
  void initState() {
    super.initState();
    _loadInvoices();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadInvoices() async {
    setState(() => _loading = true);
    try {
      final repo = ref.read(invoicingRepositoryProvider);
      final page = await repo.list(filter: 'to_pay', customerId: widget.customerId, limit: 50);
      if (!mounted) return;
      setState(() { _invoices = page.items; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  void _selectInvoice(InvoiceRow inv) {
    final methods = ref.read(posPaymentMethodsProvider).valueOrNull ?? [];
    final cash = methods.where((m) => m.type == 'cash').firstOrNull;
    setState(() {
      _selected = inv;
      _amountCtrl.text = inv.amountResidual.toStringAsFixed(2);
      _selectedMethodId = cash?.id ?? methods.firstOrNull?.id;
    });
  }

  Future<void> _pay() async {
    if (_selected == null || _selectedMethodId == null) return;
    final amount = double.tryParse(_amountCtrl.text);
    if (amount == null || amount <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Enter a valid amount')));
      return;
    }
    final methods = ref.read(posPaymentMethodsProvider).valueOrNull ?? [];
    final method = methods.where((m) => m.id == _selectedMethodId).firstOrNull;
    final mode = _posToInvoicingMode[method?.type ?? 'cash'] ?? 'CASH';
    setState(() => _paying = true);
    try {
      final repo = ref.read(invoicingRepositoryProvider);
      await repo.registerPayment(
        _selected!.id,
        amount: amount,
        paymentMode: mode,
        memo: 'Collected at POS register',
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Payment of ${_fmt.format(amount)} ETB on ${_selected!.name}')),
      );
      setState(() { _selected = null; _paying = false; });
      _loadInvoices();
    } catch (e) {
      if (!mounted) return;
      setState(() => _paying = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return DraggableScrollableSheet(
      initialChildSize: 0.7,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      expand: false,
      builder: (context, scrollController) => Container(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16), decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(2)))),
            Text(
              _selected != null ? 'Pay ${_selected!.name}' : 'Open Invoices — ${widget.customerName}',
              style: theme.textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            if (_selected != null) ..._buildPaymentForm(theme)
            else if (_loading) const Expanded(child: Center(child: CircularProgressIndicator()))
            else if (_invoices.isEmpty) const Expanded(child: Center(child: Text('No open invoices for this customer')))
            else Expanded(
              child: ListView.builder(
                controller: scrollController,
                itemCount: _invoices.length,
                itemBuilder: (ctx, i) {
                  final inv = _invoices[i];
                  return Card(
                    child: ListTile(
                      title: Text(inv.name ?? 'Draft', style: const TextStyle(fontWeight: FontWeight.bold)),
                      subtitle: Text('${inv.invoiceDate != null ? DateFormat('yyyy-MM-dd').format(inv.invoiceDate!) : ''} • ${inv.origin ?? 'Direct'}'),
                      trailing: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text('${_fmt.format(inv.amountResidual)} ETB', style: const TextStyle(fontWeight: FontWeight.bold)),
                          Text('of ${_fmt.format(inv.amountTotal)}', style: theme.textTheme.bodySmall),
                        ],
                      ),
                      onTap: () => _selectInvoice(inv),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _buildPaymentForm(ThemeData theme) {
    final methods = ref.watch(posPaymentMethodsProvider).valueOrNull ?? [];
    final paid = _selected!.amountTotal - _selected!.amountResidual;
    return [
      Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              _row('Invoice', _selected!.name ?? ''),
              _row('Total', '${_fmt.format(_selected!.amountTotal)} ETB'),
              _row('Paid', '${_fmt.format(paid)} ETB'),
              const Divider(),
              _row('Remaining', '${_fmt.format(_selected!.amountResidual)} ETB', bold: true),
            ],
          ),
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _amountCtrl,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: const InputDecoration(labelText: 'Payment Amount', border: OutlineInputBorder()),
      ),
      const SizedBox(height: 12),
      const Text('Payment Method', style: TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 8),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: methods.where((m) => m.type != 'customer_account').map((m) {
          final selected = m.id == _selectedMethodId;
          return ChoiceChip(
            label: Text(m.name),
            selected: selected,
            onSelected: (_) => setState(() => _selectedMethodId = m.id),
          );
        }).toList(),
      ),
      const SizedBox(height: 16),
      Row(
        children: [
          OutlinedButton(onPressed: () => setState(() => _selected = null), child: const Text('Back')),
          const SizedBox(width: 12),
          Expanded(
            child: FilledButton(
              onPressed: _paying ? null : _pay,
              child: _paying ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text('Pay ${_amountCtrl.text} ETB'),
            ),
          ),
        ],
      ),
    ];
  }

  Widget _row(String label, String value, {bool bold = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: Colors.grey[600])),
        Text(value, style: TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal)),
      ],
    ),
  );
}
