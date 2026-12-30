import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/product_models.dart';
import '../providers/products_providers.dart';
import '../repositories/products_repository.dart';
import '../widgets/products_common.dart';
import '../widgets/product_variants_prices.dart';
import '../widgets/product_media_view.dart';
import '../widgets/product_structure_section.dart';
import 'product_form_screen.dart';

/// One product: details with e-invoicing readiness, and its full change history (featureslist §30).
class ProductDetailScreen extends ConsumerWidget {
  final String productId;

  const ProductDetailScreen({super.key, required this.productId});

  Future<void> _toggleArchive(BuildContext context, WidgetRef ref, Product p) async {
    final archiving = p.isActive;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(archiving ? 'Archive product?' : 'Restore product?'),
        content: Text(archiving
            ? '"${p.name}" will be hidden from lists and scanners. Its history is kept and you can restore it later.'
            : '"${p.name}" will appear in lists and scanners again.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: Text(archiving ? 'Archive' : 'Restore')),
        ],
      ),
    );
    if (ok != true) return;
    final repo = ref.read(productsRepositoryProvider);
    try {
      if (archiving) {
        await repo.archiveProduct(p.id);
      } else {
        await repo.restoreProduct(p.id);
      }
      invalidateProducts(ref);
      if (!context.mounted) return;
      showProductsSnack(context, archiving ? 'Product archived' : 'Product restored');
    } on ProductsApiException catch (e) {
      if (!context.mounted) return;
      showProductsSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final productAsync = ref.watch(productDetailProvider(productId));
    final product = productAsync.asData?.value;

    final showVariants = product != null && product.hasVariants;
    final showPrices = product != null && auth.hasPermission('view_price_lists');
    final tabs = <Tab>[
      const Tab(text: 'Details'),
      if (showVariants) const Tab(text: 'Variants'),
      if (showPrices) const Tab(text: 'Prices'),
      if (product != null) Tab(text: product.mediaCount > 0 ? 'Photos (${product.mediaCount})' : 'Photos'),
      const Tab(text: 'History'),
    ];

    return DefaultTabController(
      key: ValueKey(tabs.length),
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(product?.name ?? 'Product'),
          actions: [
            if (product != null && auth.hasPermission('edit_products'))
              IconButton(
                tooltip: 'Edit',
                icon: const Icon(Icons.edit_outlined),
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<Product>(builder: (_) => ProductFormScreen(product: product)),
                ),
              ),
            if (product != null &&
                (product.isActive ? auth.hasPermission('delete_products') : auth.hasPermission('restore_products')))
              IconButton(
                tooltip: product.isActive ? 'Archive' : 'Restore',
                icon: Icon(product.isActive ? Icons.archive_outlined : Icons.unarchive_outlined),
                onPressed: () => _toggleArchive(context, ref, product),
              ),
          ],
          bottom: TabBar(isScrollable: tabs.length > 3, tabs: tabs),
        ),
        body: productAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(productDetailProvider(productId))),
          data: (p) => TabBarView(
            children: [
              _ProductDetails(product: p),
              if (showVariants) ProductVariantsView(product: p),
              if (showPrices) ProductPricesView(productId: p.id),
              ProductMediaView(product: p),
              ProductTimelineView(productId: p.id),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProductDetails extends ConsumerWidget {
  final Product product;

  const _ProductDetails({required this.product});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = product;
    final imageUrl = ref.read(productsRepositoryProvider).mediaUrl(p.imageUrl);
    final money = NumberFormat('#,##0.00');
    final excise = p.exciseRate == null
        ? '${formatNumber(p.effectiveExciseRate)}% (from category)'
        : '${formatNumber(p.exciseRate!)}%';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (!p.isActive)
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.amber.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: const Text('This product is archived: hidden from lists and scanners.'),
          ),
        if (imageUrl.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: CachedNetworkImage(
                imageUrl: imageUrl,
                height: 180,
                width: double.infinity,
                fit: BoxFit.contain,
                errorWidget: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
          ),
        if (p.isBelowCost)
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.amber.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text('Priced below cost: each sale loses ${money.format(p.costPrice - p.salesPrice)}.'),
          ),
        EimsReadinessBanner(product: p),
        if (p.compositionLabel != null) _Row('Kind', p.compositionLabel!),
        if (p.isVariant) _Row('Variant of', [p.parentName ?? '—', if (p.variantLabel != null) p.variantLabel!].join(' · ')),
        if (p.hasVariants) _Row('Variants', '${p.variantCount} (see the Variants tab)'),
        _Row('Item code', p.itemCode),
        _Row('SKU', p.sku ?? '—'),
        _Row('Type', p.typeLabel),
        _Row('Category', p.categoryName ?? '—'),
        _Row('Base unit', p.uomMorCode == null ? p.unitLabel : '${p.unitLabel} · MoR ${p.uomMorCode}'),
        if (p.salesUomId != null && p.salesUomId != p.uomId) _Row('Sales unit', p.salesUnitLabel),
        if (p.minSaleQty > 0) _Row('Minimum order', '${formatNumber(p.minSaleQty)} ${p.salesUnitLabel}'),
        if (p.saleQtyStep != null && p.saleQtyStep! > 0) _Row('Sold in multiples of', '${formatNumber(p.saleQtyStep!)} ${p.salesUnitLabel}'),
        _Row('Sales price', money.format(p.salesPrice)),
        _Row('Cost', money.format(p.costPrice)),
        _Row('Tax', kEimsTaxCodeLabels[p.taxCode] ?? p.taxCode),
        _Row('Excise', excise),
        _Row('Supply type', p.natureOfSupply == 'service' ? 'Service' : 'Goods'),
        _Row('HS code', p.harmonizationCode ?? '—'),
        _Row('Invoice description', p.invoiceDescription ?? 'Same as the name'),
        _Row('Can be sold', p.canBeSold ? 'Yes' : 'No'),
        _Row('Can be purchased', p.canBePurchased ? 'Yes' : 'No'),
        _Row('Available in Point of Sale', p.availableInPos ? 'Yes' : 'No'),
        const ProductsSectionTitle('Barcodes', icon: Icons.qr_code_2),
        if (p.barcodes.isEmpty) const Text('No barcodes'),
        for (final b in p.barcodes)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            leading: Icon(b.isPrimary ? Icons.star : Icons.qr_code),
            title: Text(b.barcode),
            subtitle: Text([
              if (b.packaging != null && b.packaging!.isNotEmpty) b.packaging!,
              'Qty ${formatNumber(b.quantity)}',
              if (b.isPrimary) 'Primary',
            ].join(' · ')),
          ),
        if (p.isActive && !p.hasVariants && p.productType != 'service' && p.productType != 'digital')
          _GenerateBarcodeButton(productId: p.id),
        ProductStructureSection(product: p),
        _VendorPricesSection(productId: p.id),
        if (p.description != null && p.description!.isNotEmpty) ...[
          const ProductsSectionTitle('Description'),
          Text(p.description!),
        ],
        if (p.isActive) _AiHelpersSection(productId: p.id),
      ],
    );
  }
}

class _VendorPricesSection extends ConsumerWidget {
  final String productId;
  const _VendorPricesSection({required this.productId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repo = ref.watch(productsRepositoryProvider);
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: repo.vendorPricesForProduct(productId),
      builder: (ctx, snap) {
        if (!snap.hasData || snap.data!.isEmpty) return const SizedBox.shrink();
        final rows = snap.data!;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const ProductsSectionTitle('Vendor Prices'),
            ...rows.map((vp) => ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(vp['vendor_name']?.toString() ?? ''),
              subtitle: Text([
                '${num.tryParse(vp['price'].toString())?.toStringAsFixed(2) ?? vp['price']} ${vp['currency'] ?? 'ETB'}',
                if (vp['min_quantity'] != null && (vp['min_quantity'] as num) > 0) 'Min ${vp['min_quantity']}',
                if (vp['lead_days'] != null && (vp['lead_days'] as num) > 0) '${vp['lead_days']}d lead',
              ].join(' · ')),
              trailing: vp['vendor_product_code'] != null
                  ? Text(vp['vendor_product_code'].toString(), style: TextStyle(color: Theme.of(ctx).colorScheme.onSurfaceVariant, fontSize: 12))
                  : null,
            )),
          ],
        );
      },
    );
  }
}

class _Row extends StatelessWidget {
  final String label;
  final String value;

  const _Row(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(label, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}

/// Read-only history of a product, newest first, loaded page by page.
class ProductTimelineView extends ConsumerStatefulWidget {
  final String productId;

  const ProductTimelineView({super.key, required this.productId});

  @override
  ConsumerState<ProductTimelineView> createState() => _ProductTimelineViewState();
}

class _ProductTimelineViewState extends ConsumerState<ProductTimelineView> {
  final List<TimelineEvent> _events = [];
  String? _cursor;
  bool _loading = false;
  bool _done = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_loading || _done) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await ref.read(productsRepositoryProvider).productTimeline(widget.productId, before: _cursor);
      if (!mounted) return;
      setState(() {
        _events.addAll(page.events);
        _cursor = page.nextCursor;
        _done = page.nextCursor == null;
        _loading = false;
      });
    } on ProductsApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_events.isEmpty && _error != null) {
      return ProductsErrorView(error: _error!, onRetry: _load);
    }
    if (_events.isEmpty && _loading) return const Center(child: CircularProgressIndicator());
    if (_events.isEmpty) return const Center(child: Text('No history yet'));
    final when = DateFormat('d MMM y, HH:mm');
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _events.length + 1,
      itemBuilder: (context, i) {
        if (i == _events.length) {
          if (_done) return const SizedBox(height: 24);
          return Center(
            child: TextButton(onPressed: _loading ? null : _load, child: Text(_loading ? 'Loading…' : 'Load older')),
          );
        }
        final e = _events[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(e.summary ?? e.eventType, style: const TextStyle(fontWeight: FontWeight.w600)),
                SizedBox(height: 4),
                Text(
                  [
                    e.createdByName ?? 'System',
                    if (e.occurredAt != null) when.format(e.occurredAt!),
                    e.clientLabel,
                  ].join(' · '),
                  style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
                if (e.eventType != 'created')
                  for (final c in e.changes)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        '${c.label}: ${formatTimelineValue(c.oldValue)} → ${formatTimelineValue(c.newValue)}',
                        style: const TextStyle(fontSize: 13),
                      ),
                    ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _GenerateBarcodeButton extends ConsumerStatefulWidget {
  final String productId;
  const _GenerateBarcodeButton({required this.productId});

  @override
  ConsumerState<_GenerateBarcodeButton> createState() => _GenerateBarcodeButtonState();
}

class _GenerateBarcodeButtonState extends ConsumerState<_GenerateBarcodeButton> {
  bool _loading = false;

  Future<void> _generate(String type) async {
    setState(() => _loading = true);
    try {
      final repo = ref.read(productsRepositoryProvider);
      if (type == 'qr') {
        await repo.generateSignedQr(widget.productId);
        if (!mounted) return;
        showProductsSnack(context, 'Signed QR code generated');
      } else {
        final res = await repo.generateBarcode(widget.productId, type);
        if (!mounted) return;
        showProductsSnack(context, '${type.toUpperCase()} barcode generated: ${res['barcode']}');
      }
      invalidateProducts(ref);
    } on ProductsApiException catch (e) {
      if (!mounted) return;
      showProductsSnack(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Wrap(
        spacing: 8,
        children: [
          OutlinedButton.icon(
            onPressed: _loading ? null : () => _showPicker(context),
            icon: _loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.add),
            label: const Text('Generate barcode'),
          ),
        ],
      ),
    );
  }

  void _showPicker(BuildContext context) {
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.barcode_reader),
              title: const Text('Code-128'),
              subtitle: const Text('From the product SKU or item code'),
              onTap: () { Navigator.pop(ctx); _generate('code128'); },
            ),
            ListTile(
              leading: const Icon(Icons.barcode_reader),
              title: const Text('EAN-13'),
              subtitle: const Text('Auto-numbered from Product Settings'),
              onTap: () { Navigator.pop(ctx); _generate('ean13'); },
            ),
            ListTile(
              leading: const Icon(Icons.barcode_reader),
              title: const Text('UPC-A'),
              subtitle: const Text('Auto-numbered from Product Settings'),
              onTap: () { Navigator.pop(ctx); _generate('upca'); },
            ),
            ListTile(
              leading: const Icon(Icons.qr_code_2),
              title: const Text('Signed QR code'),
              subtitle: const Text('Tamper-proof with HMAC signature'),
              onTap: () { Navigator.pop(ctx); _generate('qr'); },
            ),
          ],
        ),
      ),
    );
  }
}

class _AiHelpersSection extends ConsumerStatefulWidget {
  final String productId;
  const _AiHelpersSection({required this.productId});

  @override
  ConsumerState<_AiHelpersSection> createState() => _AiHelpersState();
}

class _AiHelpersState extends ConsumerState<_AiHelpersSection> {
  bool _busy = false;
  String? _generatedDesc;

  Future<void> _generateDescription() async {
    setState(() => _busy = true);
    try {
      final repo = ref.read(productsRepositoryProvider);
      final result = await repo.generateDescription(widget.productId);
      if (!mounted) return;
      setState(() => _generatedDesc = result['description'] as String?);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Description generated')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const ProductsSectionTitle('AI helpers'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(
            onPressed: _busy ? null : _generateDescription,
            icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.auto_awesome, size: 18),
            label: const Text('Generate description'),
          ),
        ]),
        if (_generatedDesc != null) ...[
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(8)),
            child: Text(_generatedDesc!, style: Theme.of(context).textTheme.bodyMedium),
          ),
        ],
      ],
    );
  }
}
