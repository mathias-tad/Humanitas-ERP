import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../widgets/phone_tracker_card.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../providers/fleet_providers.dart';
import 'vehicles_screen.dart';
import 'drivers_screen.dart';
import 'gps_devices_screen.dart';
import 'live_map_screen.dart';
import 'alerts_screen.dart';
import 'rental_bookings_screen.dart';
import 'fleet_reports_screen.dart';
import 'fleet_settings_screen.dart';

/// Fleet Management permissions (the server's fleet.permissions.ts).
abstract final class FleetPerm {
  static const viewVehicles = 'view_vehicles';
  static const createVehicles = 'create_vehicles';
  static const editVehicles = 'edit_vehicles';
  static const deleteVehicles = 'delete_vehicles';
  static const archiveVehicles = 'archive_vehicles';
  static const viewDrivers = 'view_drivers';
  static const createDrivers = 'create_drivers';
  static const editDrivers = 'edit_drivers';
  static const viewGpsDevices = 'view_gps_devices';
  static const editGpsDevices = 'edit_gps_devices';
  static const createGpsDevices = 'create_gps_devices';
  static const authorizeGpsDevices = 'authorize_gps_devices';
  static const viewFuelLogs = 'view_fuel_logs';
  static const createFuelLogs = 'create_fuel_logs';
  static const viewMaintenance = 'view_maintenance';
  static const createMaintenance = 'create_maintenance';
  static const viewAlerts = 'view_fleet_alerts';
  static const editAlerts = 'acknowledge_fleet_alerts';
  static const resolveAlerts = 'resolve_fleet_alerts';
  static const viewTrips = 'view_trips';
  static const viewFleetReports = 'view_fleet_reports';
  static const viewFleetSettings = 'view_fleet_settings';
  static const editFleetSettings = 'edit_fleet_settings';
  static const viewRentalBookings = 'view_rentals';
  static const createRentalBookings = 'create_rentals';
  static const editRentalBookings = 'edit_rentals';
  static const viewRentalTimesheets = 'view_rental_timesheets';
  static const approveRentalTimesheets = 'approve_rental_timesheets';
}

/// Fleet Management dashboard screen.
class FleetDashboardScreen extends ConsumerWidget {
  const FleetDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fleet Management')),
        body: const Center(child: Text('Fleet Management module is not subscribed.')),
      );
    }
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final dashboard = ref.watch(fleetDashboardProvider);
    final fmt = NumberFormat('#,##0.00', 'en');

    return Scaffold(
      appBar: AppBar(
        title: Text(
          'Fleet Management',
          style: GoogleFonts.inter(fontWeight: FontWeight.w700),
        ),
      ),
      body: Column(
        children: [
          const PhoneTrackerCard(),
          Expanded(
            child: dashboard.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                const SizedBox(height: 12),
                Text('Could not load dashboard', style: GoogleFonts.inter(fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(e.toString(), textAlign: TextAlign.center),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: () => ref.invalidate(fleetDashboardProvider),
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
        data: (stats) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(fleetDashboardProvider),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // ── KPI cards ──
                Text(
                  'Fleet Overview',
                  style: GoogleFonts.inter(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    _KpiCard(label: 'Total', value: '${stats.totalVehicles}', icon: Icons.local_shipping, color: Theme.of(context).colorScheme.primary),
                    _KpiCard(label: 'Moving', value: '${stats.moving}', icon: Icons.directions_car, color: AppColors.success),
                    _KpiCard(label: 'Idle', value: '${stats.idle}', icon: Icons.hourglass_empty, color: AppColors.warning),
                    _KpiCard(label: 'Parked', value: '${stats.parked}', icon: Icons.local_parking, color: Theme.of(context).colorScheme.secondary),
                    _KpiCard(label: 'Offline', value: '${stats.offline}', icon: Icons.wifi_off, color: Colors.grey),
                    _KpiCard(label: 'Alerts', value: '${stats.activeAlerts}', icon: Icons.warning_amber, color: AppColors.error),
                    _KpiCard(label: 'Maint. Due', value: '${stats.maintenanceDue}', icon: Icons.build, color: Theme.of(context).colorScheme.onPrimaryContainer),
                  ],
                ),
                const SizedBox(height: 16),

                // ── Operating cost ──
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: AppColors.success.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Icon(Icons.attach_money, color: AppColors.success),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Operating Cost This Month',
                                style: GoogleFonts.inter(
                                  fontSize: 13,
                                  color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'ETB ${fmt.format(stats.totalCostMonth)}',
                                style: GoogleFonts.inter(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.success),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 24),

                // ── Quick navigation ──
                Text(
                  'Quick Navigation',
                  style: GoogleFonts.inter(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                  ),
                ),
                const SizedBox(height: 12),
                GridView.count(
                  crossAxisCount: 4,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  children: [
                    if (auth.hasPermission(FleetPerm.viewVehicles))
                      _NavTile(
                        icon: Icons.local_shipping,
                        label: 'Vehicles',
                        color: Theme.of(context).colorScheme.primary,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const VehiclesScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewDrivers))
                      _NavTile(
                        icon: Icons.person,
                        label: 'Drivers',
                        color: Theme.of(context).colorScheme.secondary,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DriversScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewGpsDevices))
                      _NavTile(
                        icon: Icons.gps_fixed,
                        label: 'GPS Devices',
                        color: Theme.of(context).colorScheme.secondary,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const GpsDevicesScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewVehicles))
                      _NavTile(
                        icon: Icons.map,
                        label: 'Live Map',
                        color: AppColors.success,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LiveMapScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewAlerts))
                      _NavTile(
                        icon: Icons.warning_amber,
                        label: 'Alerts',
                        color: AppColors.error,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AlertsScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewRentalBookings))
                      _NavTile(
                        icon: Icons.car_rental,
                        label: 'Rentals',
                        color: AppColors.warning,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RentalBookingsScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewFleetReports))
                      _NavTile(
                        icon: Icons.bar_chart,
                        label: 'Reports',
                        color: Theme.of(context).colorScheme.onPrimaryContainer,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FleetReportsScreen())),
                      ),
                    if (auth.hasPermission(FleetPerm.viewFleetSettings))
                      _NavTile(
                        icon: Icons.settings,
                        label: 'Settings',
                        color: Theme.of(context).colorScheme.secondary,
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FleetSettingsScreen())),
                      ),
                  ],
                ),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
          ),
          ),
        ],
      ),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  const _KpiCard({required this.label, required this.value, required this.icon, required this.color});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: (MediaQuery.of(context).size.width - 52) / 4,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          child: Column(
            children: [
              Icon(icon, color: color, size: 20),
              const SizedBox(height: 6),
              Text(value, style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700, color: color)),
              const SizedBox(height: 2),
              Text(
                label,
                style: GoogleFonts.inter(fontSize: 10, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6)),
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _NavTile({required this.icon, required this.label, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: color.withValues(alpha: 0.2), width: 1),
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            style: GoogleFonts.inter(
              fontSize: 11,
              fontWeight: FontWeight.w500,
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.75),
            ),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }
}
