import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';

/// Maintenance plans list for a vehicle (paged).
class MaintenanceScreen extends ConsumerWidget {
  final String vehicleId;
  const MaintenanceScreen({super.key, required this.vehicleId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewMaintenance)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Maintenance')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final pagerState = ref.watch(maintenancePlanPagesProvider(vehicleId));
    final canCreate = auth.hasPermission(FleetPerm.createMaintenance);

    return Scaffold(
      appBar: AppBar(title: const Text('Maintenance Plans')),
      floatingActionButton: canCreate
          ? FloatingActionButton(
              tooltip: 'Add service log',
              onPressed: () => _showServiceLogForm(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: pagerState.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(maintenancePlanPagesProvider(vehicleId).notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (page) {
          final plans = page.items;
          if (plans.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.build_circle_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  SizedBox(height: 12),
                  Text('No maintenance plans', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(maintenancePlanPagesProvider(vehicleId).notifier).refresh(),
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: plans.length + 1,
              itemBuilder: (context, i) {
                if (i == plans.length) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Column(
                      children: [
                        Text(
                          'Showing ${plans.length} of ${page.total}',
                          style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                        if (page.hasMore) ...[
                          const SizedBox(height: 8),
                          OutlinedButton(
                            onPressed: () => ref.read(maintenancePlanPagesProvider(vehicleId).notifier).loadMore(),
                            child: const Text('Load more'),
                          ),
                        ],
                      ],
                    ),
                  );
                }
                return _PlanCard(plan: plans[i]);
              },
            ),
          );
        },
      ),
    );
  }

  void _showServiceLogForm(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _AddServiceLogForm(vehicleId: vehicleId, ref: ref),
    );
  }
}

class _PlanCard extends StatelessWidget {
  final MaintenancePlan plan;
  const _PlanCard({required this.plan});

  @override
  Widget build(BuildContext context) {
    final dateStr = plan.lastServiceDate != null
        ? DateFormat('dd MMM yyyy').format(plan.lastServiceDate!)
        : 'Never';
    final kmStr = plan.lastServiceKm != null
        ? NumberFormat('#,##0').format(plan.lastServiceKm)
        : '-';

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    plan.name,
                    style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 15),
                  ),
                ),
                if (plan.isDue)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.error.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      'DUE',
                      style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: Theme.of(context).colorScheme.error),
                    ),
                  ),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: _statusColor(context, plan.status).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    plan.statusLabel,
                    style: GoogleFonts.inter(
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      color: _statusColor(context, plan.status),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                if (plan.triggerDays != null)
                  _TriggerInfo(icon: Icons.calendar_today, text: 'Every ${plan.triggerDays} days'),
                if (plan.triggerKm != null)
                  _TriggerInfo(icon: Icons.speed, text: 'Every ${NumberFormat('#,##0').format(plan.triggerKm)} km'),
                if (plan.triggerHours != null)
                  _TriggerInfo(icon: Icons.timer, text: 'Every ${NumberFormat('#,##0').format(plan.triggerHours)} hours'),
              ],
            ),
            SizedBox(height: 8),
            Row(
              children: [
                Text('Last service: ', style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                Text(dateStr, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500)),
                SizedBox(width: 16),
                Text('at ', style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                Text('$kmStr km', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Color _statusColor(BuildContext context, String s) => switch (s) {
        'overdue' || 'due_today' => Theme.of(context).colorScheme.error,
        'due_soon' => AppColors.warning,
        'on_track' => AppColors.success,
        'never_serviced' => Theme.of(context).colorScheme.onSurfaceVariant,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };
}

class _TriggerInfo extends StatelessWidget {
  final IconData icon;
  final String text;
  const _TriggerInfo({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
        SizedBox(width: 4),
        Text(text, style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ],
    );
  }
}

class _AddServiceLogForm extends StatefulWidget {
  final String vehicleId;
  final WidgetRef ref;
  const _AddServiceLogForm({required this.vehicleId, required this.ref});

  @override
  State<_AddServiceLogForm> createState() => _AddServiceLogFormState();
}

class _AddServiceLogFormState extends State<_AddServiceLogForm> {
  final _odometerCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final _costCtrl = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _odometerCtrl.dispose();
    _notesCtrl.dispose();
    _costCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    final nav = Navigator.of(context);
    try {
      await widget.ref.read(fleetRepositoryProvider).createServiceLog({
        'vehicle_id': widget.vehicleId,
        if (_odometerCtrl.text.trim().isNotEmpty) 'odometer_km': double.tryParse(_odometerCtrl.text),
        if (_notesCtrl.text.trim().isNotEmpty) 'notes': _notesCtrl.text.trim(),
        if (_costCtrl.text.trim().isNotEmpty) 'cost': double.tryParse(_costCtrl.text),
      });
      messenger.showSnackBar(
        const SnackBar(content: Text('Service log added'), backgroundColor: AppColors.success),
      );
      widget.ref.read(maintenancePlanPagesProvider(widget.vehicleId).notifier).refresh();
      nav.pop();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Add Service Log', style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w700)),
            const SizedBox(height: 16),
            TextField(
              controller: _odometerCtrl,
              decoration: const InputDecoration(labelText: 'Odometer (km)', border: OutlineInputBorder()),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _costCtrl,
              decoration: const InputDecoration(labelText: 'Cost (ETB)', border: OutlineInputBorder()),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notesCtrl,
              decoration: const InputDecoration(labelText: 'Notes', border: OutlineInputBorder()),
              maxLines: 3,
            ),
            SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _saving ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Theme.of(context).colorScheme.primary,
                  foregroundColor: Colors.white,
                ),
                child: _saving
                    ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Save'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
