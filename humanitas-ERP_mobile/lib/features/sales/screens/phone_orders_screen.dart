import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/sales_enhancement_models.dart';
import '../providers/sales_providers.dart';

const _stateLabels = {'draft': 'Draft', 'confirmed': 'Confirmed', 'converted': 'Converted', 'cancelled': 'Cancelled'};
const _stateColors = {'draft': Colors.grey, 'confirmed': Colors.blue, 'converted': Colors.green, 'cancelled': Colors.red};

class PhoneOrdersScreen extends ConsumerStatefulWidget {
  const PhoneOrdersScreen({super.key});

  @override
  ConsumerState<PhoneOrdersScreen> createState() => _PhoneOrdersScreenState();
}

class _PhoneOrdersScreenState extends ConsumerState<PhoneOrdersScreen> {
  List<PhoneOrderRow> _orders = [];
  bool _loading = true;
  String? _stateFilter;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await ref.read(salesRepositoryProvider).listPhoneOrders(state: _stateFilter);
      if (!mounted) return;
      setState(() { _orders = data; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _requestDraft(PhoneOrderRow po) async {
    try {
      await ref.read(salesRepositoryProvider).requestAiDraft(po.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('AI draft requested')));
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_phone_orders')) {
      return Scaffold(appBar: AppBar(title: const Text('Phone Orders')), body: const Center(child: Text('Access denied')));
    }
    return Scaffold(
      appBar: AppBar(
        title: const Text('Phone Orders'),
        actions: [
          PopupMenuButton<String?>(
            tooltip: 'Filter by state',
            icon: const Icon(Icons.filter_list),
            onSelected: (v) { _stateFilter = v; _load(); },
            itemBuilder: (_) => [
              const PopupMenuItem(value: null, child: Text('All states')),
              ..._stateLabels.entries.map((e) => PopupMenuItem(value: e.key, child: Text(e.value))),
            ],
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _orders.isEmpty
              ? const Center(child: Text('No phone orders recorded yet.'))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _orders.length,
                    itemBuilder: (_, i) {
                      final po = _orders[i];
                      return Card(
                        margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(child: Text(po.createdByName ?? 'Agent', style: const TextStyle(fontWeight: FontWeight.w600))),
                                  Chip(
                                    label: Text(_stateLabels[po.state] ?? po.state, style: const TextStyle(fontSize: 11)),
                                    backgroundColor: (_stateColors[po.state] ?? Colors.grey).withValues(alpha: 0.15),
                                    padding: EdgeInsets.zero,
                                    materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  ),
                                ],
                              ),
                              if (po.notes != null || po.transcript != null)
                                Padding(
                                  padding: const EdgeInsets.only(top: 4),
                                  child: Text(po.notes ?? po.transcript ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant, fontSize: 13)),
                                ),
                              if (po.createdAt != null)
                                Padding(padding: const EdgeInsets.only(top: 4), child: Text(po.createdAt!.toLocal().toString().substring(0, 16), style: const TextStyle(fontSize: 11, color: Colors.grey))),
                              if (po.orderName != null)
                                Padding(padding: const EdgeInsets.only(top: 4), child: Text('Linked: ${po.orderName}', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.primary))),
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  if (!po.aiDraft && po.state == 'draft' && auth.hasPermission('create_phone_orders'))
                                    TextButton.icon(
                                      onPressed: () => _requestDraft(po),
                                      icon: const Icon(Icons.auto_awesome, size: 16),
                                      label: const Text('AI draft'),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}
