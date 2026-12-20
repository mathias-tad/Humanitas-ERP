import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';
import 'trips_screen.dart';
import 'fuel_log_screen.dart';
import 'maintenance_screen.dart';
import 'alerts_screen.dart';
import 'vehicle_history_screen.dart';

/// Vehicle detail screen showing full info, quick links, and actions.
class VehicleDetailScreen extends ConsumerWidget {
  final String vehicleId;
  const VehicleDetailScreen({super.key, required this.vehicleId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final canEdit = auth.hasPermission(FleetPerm.editVehicles);
    final canArchive = auth.hasPermission(FleetPerm.archiveVehicles);
    final detail = ref.watch(vehicleDetailProvider(vehicleId));
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final fmt = NumberFormat('#,##0.0', 'en');

    return Scaffold(
      appBar: AppBar(
        title: Text('Vehicle Details', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
        actions: [
          if (canEdit)
            IconButton(
              tooltip: 'Edit vehicle',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Vehicle edit form coming soon')),
                );
              },
            ),
          if (canArchive)
            IconButton(
              tooltip: 'Archive vehicle',
              icon: const Icon(Icons.archive_outlined),
              onPressed: () => _showArchiveDialog(context, ref),
            ),
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                const SizedBox(height: 12),
                Text('Could not load vehicle', style: GoogleFonts.inter(fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(e.toString(), textAlign: TextAlign.center),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: () => ref.invalidate(vehicleDetailProvider(vehicleId)),
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
        data: (v) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(vehicleDetailProvider(vehicleId)),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // ── Header ──
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(Icons.local_shipping, size: 28, color: Theme.of(context).colorScheme.primary),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(v.plate, style: GoogleFonts.inter(fontSize: 22, fontWeight: FontWeight.w800)),
                            ),
                            _buildStatusBadge(v.status, v.statusLabel),
                          ],
                        ),
                        if (v.displayName.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text(
                            [v.displayName, if (v.year != null) '${v.year}'].join(' - '),
                            style: GoogleFonts.inter(
                              fontSize: 15,
                              color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),

                // ── Vehicle info ──
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Vehicle Information', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700)),
                        const SizedBox(height: 12),
                        if (v.typeName != null) _InfoRow(label: 'Type', value: v.typeName!),
                        if (v.vin != null) _InfoRow(label: 'VIN', value: v.vin!),
                        if (v.engineNumber != null) _InfoRow(label: 'Engine No.', value: v.engineNumber!),
                        if (v.color != null) _InfoRow(label: 'Color', value: v.color!),
                        if (v.seats != null) _InfoRow(label: 'Seats', value: '${v.seats}'),
                        if (v.payloadKg != null) _InfoRow(label: 'Payload', value: '${fmt.format(v.payloadKg!)} kg'),
                        if (v.powertrain != null) _InfoRow(label: 'Powertrain', value: v.powertrainLabel),
                        if (v.tankCapacityLitres != null) _InfoRow(label: 'Tank capacity', value: '${fmt.format(v.tankCapacityLitres!)} L'),
                        if (v.batteryCapacityKwh != null) _InfoRow(label: 'Battery capacity', value: '${fmt.format(v.batteryCapacityKwh!)} kWh'),
                        if (v.tyreSize != null) _InfoRow(label: 'Tyre size', value: v.tyreSize!),
                        _InfoRow(label: 'Meter type', value: v.meterType),
                        _InfoRow(label: 'Odometer', value: '${fmt.format(v.currentOdometerKm)} km'),
                        if (v.currentEngineHours > 0) _InfoRow(label: 'Engine hours', value: fmt.format(v.currentEngineHours)),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),

                // ── Current driver ──
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        CircleAvatar(
                          backgroundColor: Theme.of(context).colorScheme.primary.withValues(alpha: 0.15),
                          child: Icon(Icons.person, color: Theme.of(context).colorScheme.primary),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Current Driver', style: GoogleFonts.inter(fontSize: 12, color: Colors.grey)),
                              const SizedBox(height: 2),
                              Text(
                                v.driverName ?? 'No driver assigned',
                                style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 20),

                // ── Quick links ──
                Text(
                  'More',
                  style: GoogleFonts.inter(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                  ),
                ),
                const SizedBox(height: 8),
                if (auth.hasPermission(FleetPerm.viewTrips))
                  _QuickLink(
                    icon: Icons.history,
                    label: 'History',
                    color: Theme.of(context).colorScheme.secondary,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => VehicleHistoryScreen(vehicleId: v.id, vehicle: v),
                      ),
                    ),
                  ),
                if (auth.hasPermission(FleetPerm.viewTrips))
                  _QuickLink(
                    icon: Icons.route,
                    label: 'Trips',
                    color: AppColors.success,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => TripsScreen(vehicleId: v.id)),
                    ),
                  ),
                if (auth.hasPermission(FleetPerm.viewFuelLogs))
                  _QuickLink(
                    icon: Icons.local_gas_station,
                    label: 'Fuel logs',
                    color: AppColors.warning,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => FuelLogScreen(vehicleId: v.id)),
                    ),
                  ),
                if (auth.hasPermission(FleetPerm.viewMaintenance))
                  _QuickLink(
                    icon: Icons.build,
                    label: 'Maintenance',
                    color: Theme.of(context).colorScheme.onPrimaryContainer,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => MaintenanceScreen(vehicleId: v.id)),
                    ),
                  ),
                if (auth.hasPermission(FleetPerm.viewAlerts))
                  _QuickLink(
                    icon: Icons.warning_amber,
                    label: 'Alerts',
                    color: AppColors.error,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const AlertsScreen()),
                    ),
                  ),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildStatusBadge(String status, String label) {
    final color = switch (status) {
      'active' => AppColors.success,
      'archived' => Colors.grey,
      _ => Colors.grey,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(label, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
    );
  }

  void _showArchiveDialog(BuildContext context, WidgetRef ref) {
    final reasons = ['No longer needed', 'Sold', 'Totaled', 'Retired', 'Other'];
    final messenger = ScaffoldMessenger.of(context);

    showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Archive vehicle'),
        children: [
          for (final r in reasons)
            SimpleDialogOption(
              onPressed: () => Navigator.of(ctx).pop(r),
              child: Text(r),
            ),
        ],
      ),
    ).then((reason) async {
      if (reason == null) return;
      try {
        await ref.read(fleetRepositoryProvider).archiveVehicle(vehicleId, reason);
        ref.invalidate(vehicleDetailProvider(vehicleId));
        messenger.showSnackBar(const SnackBar(content: Text('Vehicle archived')));
      } catch (e) {
        messenger.showSnackBar(SnackBar(content: Text('Failed to archive: $e')));
      }
    });
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const _InfoRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: GoogleFonts.inter(
                fontSize: 13,
                color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickLink extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
  const _QuickLink({required this.icon, required this.label, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 6),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: color.withValues(alpha: 0.1),
          child: Icon(icon, color: color, size: 20),
        ),
        title: Text(label, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w500)),
        trailing: const Icon(Icons.chevron_right, size: 20),
        onTap: onTap,
      ),
    );
  }
}
