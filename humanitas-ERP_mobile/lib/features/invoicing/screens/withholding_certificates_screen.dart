import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/withholding_cert_models.dart';
import '../providers/withholding_certs_providers.dart';
import 'new_withholding_certificate_screen.dart';
import 'withholding_certificate_detail_screen.dart';

final _day = DateFormat.yMMMd();

Color _stateColor(BuildContext context, String state) => switch (state) {
      'draft' => Theme.of(context).colorScheme.onSurfaceVariant,
      'confirmed' => Theme.of(context).colorScheme.primary,
      'sent' => Theme.of(context).colorScheme.secondary,
      'cancelled' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };

Color _eimsColor(BuildContext context, String status) => switch (status) {
      'registered' => AppColors.success,
      'ready' => Theme.of(context).colorScheme.primary,
      'pending' || 'queued' => AppColors.warning,
      'refused' || 'failed' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };

/// Withholding tax certificates list screen.
/// Tabs: All, Drafts, Confirmed, Registered, Cancelled.
/// Each row shows certificate number, vendor name, TIN, withholding amount, state badge and MoR status badge.
class WithholdingCertificatesScreen extends ConsumerStatefulWidget {
  const WithholdingCertificatesScreen({super.key});

  @override
  ConsumerState<WithholdingCertificatesScreen> createState() => _WithholdingCertificatesScreenState();
}

class _WithholdingCertificatesScreenState extends ConsumerState<WithholdingCertificatesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _tab = 'all';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  /// Map tabs to query parameters for the provider.
  ({String? state, String? eimsStatus, String search}) get _query => switch (_tab) {
        'drafts' => (state: 'draft', eimsStatus: null, search: _term),
        'confirmed' => (state: 'confirmed', eimsStatus: null, search: _term),
        'registered' => (state: null, eimsStatus: 'registered', search: _term),
        'cancelled' => (state: 'cancelled', eimsStatus: null, search: _term),
        _ => (state: null, eimsStatus: null, search: _term),
      };

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => WithholdingCertificateDetailScreen(id: id)),
    );
    if (mounted) ref.invalidate(withholdingCertPagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_withholding_certificates')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Withholding certificates')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final pages = ref.watch(withholdingCertPagesProvider(_query));

    return Scaffold(
      appBar: AppBar(title: const Text('Withholding certificates')),
      floatingActionButton: auth.hasPermission('create_withholding_certificates')
          ? FloatingActionButton(
              tooltip: 'Create withholding certificate',
              onPressed: () async {
                await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NewWithholdingCertificateScreen()));
                if (mounted) ref.invalidate(withholdingCertPagesProvider);
              },
              child: const Icon(Icons.add),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                hintText: 'Certificate number, vendor name or TIN',
                prefixIcon: Icon(Icons.search),
                isDense: true,
                border: OutlineInputBorder(),
              ),
              onChanged: (t) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 300), () {
                  if (mounted) setState(() => _term = t.trim());
                });
              },
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                for (final t in const [
                  ('all', 'All'),
                  ('drafts', 'Drafts'),
                  ('confirmed', 'Confirmed'),
                  ('registered', 'Registered'),
                  ('cancelled', 'Cancelled'),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(t.$2),
                      selected: _tab == t.$1,
                      onSelected: (_) => setState(() => _tab = t.$1),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: pages.when(
              loading: () => Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
              data: (p) => p.rows.isEmpty
                  ? const Center(
                      child: Padding(
                        padding: EdgeInsets.all(24),
                        child: Text('No withholding certificates here.', textAlign: TextAlign.center),
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: () async => ref.invalidate(withholdingCertPagesProvider),
                      child: ListView.separated(
                        padding: const EdgeInsets.only(bottom: 80),
                        itemCount: p.rows.length + (p.hasMore ? 1 : 0),
                        separatorBuilder: (_, _) => Divider(height: 1),
                        itemBuilder: (context, i) {
                          if (i == p.rows.length) {
                            return Padding(
                              padding: const EdgeInsets.all(12),
                              child: Center(
                                child: Text(
                                  'Showing ${p.rows.length} of ${p.total}',
                                  style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                                ),
                              ),
                            );
                          }
                          final c = p.rows[i];
                          return ListTile(
                            title: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    c.title,
                                    style: const TextStyle(fontWeight: FontWeight.w600),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                _StateBadge(label: certStateLabels[c.state] ?? c.state, color: _stateColor(context, c.state)),
                              ],
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  [
                                    if (c.vendorName != null) c.vendorName!,
                                    if (c.vendorTin != null) 'TIN ${c.vendorTin}',
                                  ].join(' \u00B7 '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Row(
                                  children: [
                                    Text(
                                      '${money(c.withholdingAmount)} ETB',
                                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                                    ),
                                    SizedBox(width: 8),
                                    if (c.certificateDate != null)
                                      Text(
                                        _day.format(c.certificateDate!),
                                        style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                            trailing: _StateBadge(
                              label: certEimsLabels[c.eimsStatus] ?? c.eimsStatus,
                              color: _eimsColor(context, c.eimsStatus),
                            ),
                            onTap: () => _open(c.id),
                          );
                        },
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _StateBadge extends StatelessWidget {
  final String label;
  final Color color;
  const _StateBadge({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}
