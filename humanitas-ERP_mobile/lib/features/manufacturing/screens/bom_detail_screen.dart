import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/bom.dart';
import '../providers/manufacturing_providers.dart';
import '../widgets/manufacturing_common.dart';

/// BoM detail with components (lines) and operations tabs.
class BomDetailScreen extends ConsumerWidget {
  final String bomId;

  const BomDetailScreen({super.key, required this.bomId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final bomAsync = ref.watch(bomDetailProvider(bomId));

    return Scaffold(
      appBar: AppBar(
        title: Text(bomAsync.asData?.value.reference ?? 'Bill of Materials'),
      ),
      body: bomAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ManufacturingErrorView(
          error: e,
          onRetry: () => ref.invalidate(bomDetailProvider(bomId)),
        ),
        data: (bom) => _BomContent(bom: bom, auth: auth),
      ),
    );
  }
}

class _BomContent extends StatelessWidget {
  final Bom bom;
  final dynamic auth;

  const _BomContent({required this.bom, required this.auth});

  @override
  Widget build(BuildContext context) {
    final hasOps = bom.operations.isNotEmpty;
    final tabs = [
      const Tab(text: 'Components'),
      if (hasOps) const Tab(text: 'Operations'),
    ];

    return DefaultTabController(
      length: tabs.length,
      child: Column(
        children: [
          // Header
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        bom.reference,
                        style: Theme.of(context)
                            .textTheme
                            .titleLarge
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    if (!bom.isActive)
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Theme.of(context)
                              .colorScheme
                              .error
                              .withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text('Archived',
                            style: TextStyle(
                                fontSize: 11,
                                color: Theme.of(context).colorScheme.error)),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                _Row('Product', bom.productName),
                _Row('Quantity',
                    '${_qty(bom.quantity)} ${bom.unitLabel ?? ''}'),
                _Row('Type', switch (bom.type) {
                  'kit' => 'Kit',
                  'phantom' => 'Kit used in other BoMs',
                  'subcontracting' => 'Subcontracting',
                  _ => 'Manufacture this product',
                }),
                _Row('Components', '${bom.lines.length}'),
                if (hasOps) _Row('Operations', '${bom.operations.length}'),
              ],
            ),
          ),

          TabBar(tabs: tabs),
          Expanded(
            child: TabBarView(
              children: [
                _ComponentsList(lines: bom.lines),
                if (hasOps) _OperationsList(operations: bom.operations),
              ],
            ),
          ),
        ],
      ),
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
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 110,
            child: Text(label,
                style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
          Expanded(
              child:
                  Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}

class _ComponentsList extends StatelessWidget {
  final List<BomLine> lines;

  const _ComponentsList({required this.lines});

  @override
  Widget build(BuildContext context) {
    if (lines.isEmpty) {
      return const Center(child: Text('No components defined'));
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: lines.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final l = lines[i];
        return ListTile(
          contentPadding: EdgeInsets.zero,
          leading: CircleAvatar(
            backgroundColor:
                Theme.of(context).colorScheme.primaryContainer,
            child: Text('${i + 1}',
                style: TextStyle(
                    color: Theme.of(context).colorScheme.onPrimaryContainer)),
          ),
          title: Text(l.productName),
          subtitle: Text([
            if (l.isByproduct) 'By-product',
            if (l.sku != null) l.sku!,
            if (l.scrapRate > 0) '${_qty(l.scrapRate)}% scrap',
          ].join(' · ')),
          trailing: Text(
            '${_qty(l.quantity)} ${l.unitLabel ?? ''}',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        );
      },
    );
  }
}

class _OperationsList extends StatelessWidget {
  final List<BomOperation> operations;

  const _OperationsList({required this.operations});

  @override
  Widget build(BuildContext context) {
    if (operations.isEmpty) {
      return const Center(child: Text('No operations defined'));
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: operations.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final op = operations[i];
        return ListTile(
          contentPadding: EdgeInsets.zero,
          leading: CircleAvatar(
            backgroundColor:
                Theme.of(context).colorScheme.secondaryContainer,
            child: Text('${i + 1}',
                style: TextStyle(
                    color:
                        Theme.of(context).colorScheme.onSecondaryContainer)),
          ),
          title: Text(op.name),
          subtitle: Text(op.workCenterName),
          trailing: Text(
            '${_qty(op.duration)} min',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        );
      },
    );
  }
}

String _qty(double v) =>
    v == v.roundToDouble()
        ? v.toStringAsFixed(0)
        : v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');
