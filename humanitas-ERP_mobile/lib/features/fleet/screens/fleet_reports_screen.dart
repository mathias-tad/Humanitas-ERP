import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import 'fleet_dashboard_screen.dart';

/// Fleet reporting dashboard (rule 11).
class FleetReportsScreen extends ConsumerWidget {
  const FleetReportsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewFleetReports)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fleet Reports')),
        body: const Center(child: Text('Access denied')),
      );
    }

    const reports = <_ReportDef>[
      _ReportDef(
        icon: Icons.bar_chart,
        title: 'Vehicle Utilization',
        description: 'Usage rates, idle time, and operating hours per vehicle',
      ),
      _ReportDef(
        icon: Icons.local_gas_station,
        title: 'Fuel Consumption',
        description: 'Fuel costs, efficiency, and consumption trends',
      ),
      _ReportDef(
        icon: Icons.build_circle,
        title: 'Maintenance Costs',
        description: 'Service expenses, parts, and downtime analysis',
      ),
      _ReportDef(
        icon: Icons.shield,
        title: 'Driver Safety',
        description: 'Safety scores, incidents, and driving behavior',
      ),
      _ReportDef(
        icon: Icons.route,
        title: 'Trip Summary',
        description: 'Distance, duration, and route analysis',
      ),
      _ReportDef(
        icon: Icons.attach_money,
        title: 'Rental Revenue',
        description: 'Booking revenue, utilization, and customer metrics',
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('Fleet Reports')),
      body: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: reports.length,
        itemBuilder: (context, i) => _ReportTile(report: reports[i]),
      ),
    );
  }
}

class _ReportDef {
  final IconData icon;
  final String title;
  final String description;
  const _ReportDef({required this.icon, required this.title, required this.description});
}

class _ReportTile extends StatelessWidget {
  final _ReportDef report;
  const _ReportTile({required this.report});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          ListTile(
            leading: CircleAvatar(
              backgroundColor: AppColors.tealSurface,
              child: Icon(report.icon, color: AppColors.teal, size: 22),
            ),
            title: Text(report.title, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
            subtitle: Text(report.description, style: GoogleFonts.inter(fontSize: 12, color: Colors.grey[600])),
            trailing: const Icon(Icons.chevron_right, color: Colors.grey),
          ),
          // Coming Soon overlay with backdrop blur (rule 13)
          Positioned.fill(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 2, sigmaY: 2),
                child: Container(
                  color: Colors.white.withValues(alpha: 0.5),
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.9),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        'Coming Soon',
                        style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white),
                      ),
                    ),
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
