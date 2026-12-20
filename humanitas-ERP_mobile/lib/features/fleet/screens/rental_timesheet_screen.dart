import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';

/// Rental timesheet list screen.
class RentalTimesheetScreen extends ConsumerWidget {
  const RentalTimesheetScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewRentalTimesheets)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Rental Timesheets')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final tsAsync = ref.watch(rentalTimesheetsProvider);
    final canApprove = auth.hasPermission(FleetPerm.approveRentalTimesheets);

    return Scaffold(
      appBar: AppBar(title: const Text('Rental Timesheets')),
      body: tsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.invalidate(rentalTimesheetsProvider),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (data) {
          final items = (data['data'] as List?) ?? [];
          if (items.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.schedule_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  SizedBox(height: 12),
                  Text('No timesheets', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
                ],
              ),
            );
          }
          return ListView.builder(
            padding: const EdgeInsets.all(12),
            itemCount: items.length,
            itemBuilder: (context, i) {
              final item = items[i] is Map<String, dynamic>
                  ? items[i] as Map<String, dynamic>
                  : <String, dynamic>{};
              final id = item['id']?.toString() ?? '';
              final date = item['date']?.toString() ?? '';
              final hours = item['hours']?.toString() ?? '0';
              final driver = item['driver_name']?.toString() ?? '';
              final status = item['status']?.toString() ?? 'pending';

              return Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: Theme.of(context).colorScheme.primaryContainer,
                    child: Icon(Icons.schedule, color: Theme.of(context).colorScheme.primary),
                  ),
                  title: Text(
                    driver.isEmpty ? 'Timesheet' : driver,
                    style: GoogleFonts.inter(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    '$date - ${hours}h',
                    style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                  trailing: status == 'pending' && canApprove
                      ? ElevatedButton(
                          onPressed: () => _approve(context, ref, id),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.success,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          child: Text('Approve'),
                        )
                      : Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: status == 'approved'
                                ? Colors.green.withValues(alpha: 0.15)
                                : Theme.of(context).colorScheme.surfaceContainerLow,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            status.toUpperCase(),
                            style: GoogleFonts.inter(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: status == 'approved' ? AppColors.success : Theme.of(context).colorScheme.onSurfaceVariant,
                            ),
                          ),
                        ),
                ),
              );
            },
          );
        },
      ),
    );
  }

  void _approve(BuildContext context, WidgetRef ref, String id) async {
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      await ref.read(fleetRepositoryProvider).approveTimesheet(id);
      messenger.showSnackBar(
        const SnackBar(content: Text('Timesheet approved'), backgroundColor: AppColors.success),
      );
      ref.invalidate(rentalTimesheetsProvider);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    }
  }
}
