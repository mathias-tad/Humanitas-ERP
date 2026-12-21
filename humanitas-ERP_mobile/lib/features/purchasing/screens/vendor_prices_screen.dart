import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/purchasing_providers.dart';

/// Vendor Prices list (/purchasing/vendor-prices) with detail bottom sheet.
class VendorPricesScreen extends ConsumerStatefulWidget {
  const VendorPricesScreen({super.key});

  @override
  ConsumerState<VendorPricesScreen> createState() => _VendorPricesScreenState();
}

class _VendorPricesScreenState extends ConsumerState<VendorPricesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _showDetail(BuildContext context, Map<String, dynamic> row) {
    final cs = Theme.of(context).colorScheme;
    final tt = Theme.of(context).textTheme;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                row['product_name']?.toString() ?? 'Product',
                style: tt.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 2),
              Text(
                row['vendor_name']?.toString() ?? 'Vendor',
                style: tt.bodySmall?.copyWith(color: cs.onSurfaceVariant),
              ),
              const SizedBox(height: 16),
              _PriceRow(label: 'Unit Price', value: '${row['price'] ?? 0} ${row['currency'] ?? 'ETB'}'),
              _PriceRow(label: 'Min Qty', value: '${row['min_quantity'] ?? 1}'),
              _PriceRow(label: 'Lead Time', value: '${row['delay_days'] ?? 0} days'),
              if ((row['vendor_product_code']?.toString() ?? '').isNotEmpty)
                _PriceRow(label: 'Vendor Code', value: '${row['vendor_product_code']}'),
              if ((row['valid_from']?.toString() ?? '').isNotEmpty ||
                  (row['valid_to']?.toString() ?? '').isNotEmpty)
                _PriceRow(
                  label: 'Validity',
                  value: '${row['valid_from'] ?? '—'} → ${row['valid_to'] ?? '—'}',
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_vendor_prices')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Vendor Prices')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final cs = Theme.of(context).colorScheme;
    final async = ref.watch(vendorPricesProvider(_term));

    return Scaffold(
      appBar: AppBar(title: const Text('Vendor Prices')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 280), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
              decoration: InputDecoration(
                hintText: 'Search product, SKU, or vendor...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _term.isNotEmpty
                    ? IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _search.clear();
                          setState(() => _term = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
                isDense: true,
              ),
            ),
          ),
          Expanded(
            child: async.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(
                error: e,
                onRetry: () => ref.invalidate(vendorPricesProvider(_term)),
              ),
              data: (rows) {
                if (rows.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () async => ref.invalidate(vendorPricesProvider(_term)),
                    child: ListView(
                      children: [
                        SizedBox(height: MediaQuery.of(context).size.height * 0.22),
                        Center(
                          child: Column(
                            children: [
                              Icon(Icons.sell_outlined, size: 48, color: cs.onSurfaceVariant),
                              const SizedBox(height: 12),
                              Text('No vendor prices found', style: Theme.of(context).textTheme.titleMedium),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.invalidate(vendorPricesProvider(_term)),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: rows.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final r = rows[index];
                      final product = r['product_name']?.toString() ?? 'Product';
                      final vendor = r['vendor_name']?.toString() ?? 'Vendor';
                      final minQty = r['min_quantity'] ?? 1;
                      final price = r['price'] ?? 0;
                      final currency = r['currency']?.toString() ?? 'ETB';
                      return Card(
                        child: ListTile(
                          onTap: () => _showDetail(context, r),
                          title: Text(product, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('$vendor · Min qty $minQty', maxLines: 1, overflow: TextOverflow.ellipsis),
                          trailing: Text(
                            '$price $currency',
                            style: TextStyle(fontWeight: FontWeight.w700, color: cs.primary),
                          ),
                        ),
                      );
                    },
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _PriceRow extends StatelessWidget {
  final String label;
  final String value;
  const _PriceRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 110,
            child: Text(
              label,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ),
          Expanded(
            child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}
