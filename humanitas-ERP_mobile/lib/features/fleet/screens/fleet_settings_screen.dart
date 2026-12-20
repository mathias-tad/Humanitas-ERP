import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../core/providers/auth_provider.dart';
import 'fleet_dashboard_screen.dart';

/// Fleet module settings screen.
class FleetSettingsScreen extends ConsumerWidget {
  const FleetSettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewFleetSettings)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fleet Settings')),
        body: const Center(child: Text('Access denied')),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Fleet Settings')),
      body: ListView(
        padding: const EdgeInsets.all(12),
        children: const [
          _SettingsTile(
            icon: Icons.directions_car,
            title: 'Vehicle Types',
            description: 'Configure vehicle categories and icons',
          ),
          _SettingsTile(
            icon: Icons.warning_amber,
            title: 'Alert Thresholds',
            description: 'Speed, idle time, geofence entry/exit rules',
          ),
          _SettingsTile(
            icon: Icons.fence,
            title: 'Geofence Defaults',
            description: 'Default radius, alert types, and schedules',
          ),
          _SettingsTile(
            icon: Icons.router,
            title: 'GPS Device Protocols',
            description: 'Supported tracker protocols and ports',
          ),
          _SettingsTile(
            icon: Icons.build,
            title: 'Maintenance Intervals',
            description: 'Default service schedules by vehicle type',
          ),
          _SettingsTile(
            icon: Icons.car_rental,
            title: 'Rental Policies',
            description: 'Deposit rules, inspection checklists, timesheets',
          ),
        ],
      ),
    );
  }
}

class _SettingsTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String description;

  const _SettingsTile({required this.icon, required this.title, required this.description});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Stack(
        children: [
          ListTile(
            leading: CircleAvatar(
              backgroundColor: Theme.of(context).colorScheme.primaryContainer,
              child: Icon(icon, color: Theme.of(context).colorScheme.primary, size: 22),
            ),
            title: Text(title, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
            subtitle: Text(description, style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            trailing: Icon(Icons.chevron_right, color: Theme.of(context).colorScheme.onSurfaceVariant),
            onTap: () {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('$title coming soon')),
              );
            },
          ),
          // Coming Soon overlay (rule 13)
          Positioned.fill(
            child: Container(
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.6),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.9),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    'Coming Soon',
                    style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.white),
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
