import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class TradeScreen extends ConsumerStatefulWidget {
  const TradeScreen({super.key});
  @override
  ConsumerState<TradeScreen> createState() => _TradeScreenState();
}

class _TradeScreenState extends ConsumerState<TradeScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 6, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreate(int tabIndex) {
    final refCtrl = TextEditingController();
    final titles = [
      'LC Allocation',
      'Customs Declaration',
      'Export Permit',
      'Duty Drawback',
      'Buyer Compliance',
      'Coffee Traceability',
    ];
    final title = titles[tabIndex];
    final fieldLabel = tabIndex == 4 ? 'Buyer Name *' : 'Reference *';

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New $title'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: refCtrl, decoration: InputDecoration(labelText: fieldLabel)),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                final repo = ref.read(manufacturingRepositoryProvider);
                final key = tabIndex == 4 ? 'buyer_name' : 'reference';
                final data = {key: refCtrl.text.trim()};
                switch (tabIndex) {
                  case 0: await repo.createLcAllocation(data); break;
                  case 1: await repo.createCustomsDeclaration(data); break;
                  case 2: await repo.createExportPermit(data); break;
                  case 3: await repo.createDutyDrawback(data); break;
                  case 4: await repo.createBuyerCompliance(data); break;
                  case 5: await repo.createCoffeeTraceability(data); break;
                }
                if (mounted) { showMfgSnack(context, '$title created'); setState(() {}); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_trade_records')) {
      return Scaffold(appBar: AppBar(title: const Text('Trade')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_trade_records');
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Import / Export Trade'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'LC / Forex'),
          Tab(text: 'Customs'),
          Tab(text: 'Exports'),
          Tab(text: 'Drawbacks'),
          Tab(text: 'Buyer'),
          Tab(text: 'Coffee'),
        ]),
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton(tooltip: 'New record', onPressed: () => _showCreate(_tabs.index), child: const Icon(Icons.add))
          : null,
      body: TabBarView(controller: _tabs, children: [
        // ── LC / Forex ─────────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listLcAllocations(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No LC allocations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.account_balance_outlined),
            title: Text(item['lc_number']?.toString() ?? item['reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('${item['currency']?.toString() ?? 'USD'} ${item['amount']?.toString() ?? '0'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        // ── Customs ────────────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listCustomsDeclarations(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No customs declarations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.description_outlined),
            title: Text(item['declaration_number']?.toString() ?? item['reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Duty: ${item['duty_amount']?.toString() ?? '0'} ETB'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        // ── Exports ────────────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listExportPermits(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No export permits yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.flight_takeoff_outlined),
            title: Text(item['permit_number']?.toString() ?? item['reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text(item['destination_country']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        // ── Duty Drawbacks ─────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listDutyDrawbacks(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No duty drawbacks yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.money_off_outlined),
            title: Text(item['reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Claim: ${item['claim_amount']?.toString() ?? '0'} ETB'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        // ── Buyer Compliance ───────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listBuyerCompliance(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No buyer compliance records yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.verified_user_outlined),
            title: Text(item['buyer_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text(item['standard']?.toString() ?? item['requirement']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        // ── Coffee Traceability ────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listCoffeeTraceability(search: search, page: page),
          emptyIcon: 'local_shipping', emptyLabel: 'No coffee traceability records yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.coffee_outlined),
            title: Text(item['lot_reference']?.toString() ?? item['reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Grade: ${item['ecx_grade']?.toString() ?? '-'} · ${item['origin_region']?.toString() ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
      ]),
    );
  }
}
