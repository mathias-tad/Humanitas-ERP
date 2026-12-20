import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';

/// Fleet alerts list screen.
class AlertsScreen extends ConsumerWidget {
  const AlertsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewAlerts)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fleet Alerts')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final alertsAsync = ref.watch(alertPagesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Fleet Alerts')),
      body: alertsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(alertPagesProvider.notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (page) {
          if (page.items.isEmpty) {
            return RefreshIndicator(
              onRefresh: () => ref.read(alertPagesProvider.notifier).refresh(),
              child: ListView(
                children: [
                  SizedBox(height: 120),
                  Center(child: Icon(Icons.notifications_off_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SizedBox(height: 12),
                  Center(child: Text('No alerts', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(alertPagesProvider.notifier).refresh(),
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: page.items.length + 1,
              itemBuilder: (context, i) {
                if (i == page.items.length) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Column(
                      children: [
                        Text(
                          'Showing ${page.items.length} of ${page.total}',
                          style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                        if (page.hasMore) ...[
                          const SizedBox(height: 8),
                          OutlinedButton(
                            onPressed: () => ref.read(alertPagesProvider.notifier).loadMore(),
                            child: const Text('Load more'),
                          ),
                        ],
                      ],
                    ),
                  );
                }
                return _AlertCard(alert: page.items[i]);
              },
            ),
          );
        },
      ),
    );
  }
}

class _AlertCard extends ConsumerWidget {
  final FleetAlert alert;
  const _AlertCard({required this.alert});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final canEdit = auth.hasPermission(FleetPerm.editAlerts);
    final severityColor = Color(alert.severityColor);
    final dateStr = alert.createdAt != null
        ? DateFormat('dd MMM yyyy HH:mm').format(alert.createdAt!)
        : '';

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: IntrinsicHeight(
        child: Row(
          children: [
            Container(width: 5, decoration: BoxDecoration(
              color: severityColor,
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(12),
                bottomLeft: Radius.circular(12),
              ),
            )),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: severityColor.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            alert.severity.toUpperCase(),
                            style: GoogleFonts.inter(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              color: severityColor,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            alert.alertType,
                            style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 4),
                    Text(
                      alert.message,
                      style: GoogleFonts.inter(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    SizedBox(height: 6),
                    Row(
                      children: [
                        if (alert.vehiclePlate != null) ...[
                          Icon(Icons.local_shipping, size: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
                          SizedBox(width: 4),
                          Text(alert.vehiclePlate!, style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                          const SizedBox(width: 12),
                        ],
                        if (dateStr.isNotEmpty)
                          Text(dateStr, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                      ],
                    ),
                    if (canEdit && (!alert.isAcknowledged || !alert.isResolved)) ...[
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          if (!alert.isAcknowledged)
                            _ActionButton(
                              label: 'Acknowledge',
                              color: AppColors.warning,
                              onTap: () => _acknowledge(context, ref),
                            ),
                          if (alert.isAcknowledged && !alert.isResolved) ...[
                            if (!alert.isAcknowledged) const SizedBox(width: 8),
                            _ActionButton(
                              label: 'Resolve',
                              color: AppColors.success,
                              onTap: () => _resolve(context, ref),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _acknowledge(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      await ref.read(fleetRepositoryProvider).acknowledgeAlert(alert.id);
      messenger.showSnackBar(SnackBar(content: Text('Alert acknowledged'), backgroundColor: AppColors.success));
      ref.read(alertPagesProvider.notifier).refresh();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    }
  }

  void _resolve(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      await ref.read(fleetRepositoryProvider).resolveAlert(alert.id);
      messenger.showSnackBar(SnackBar(content: Text('Alert resolved'), backgroundColor: AppColors.success));
      ref.read(alertPagesProvider.notifier).refresh();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    }
  }
}

class _ActionButton extends StatelessWidget {
  final String label;
  final Color color;
  final VoidCallback onTap;
  const _ActionButton({required this.label, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 30,
      child: ElevatedButton(
        onPressed: onTap,
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          textStyle: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
        ),
        child: Text(label),
      ),
    );
  }
}
