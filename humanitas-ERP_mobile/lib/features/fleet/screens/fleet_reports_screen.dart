import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/dual_date_picker.dart';
import '../helpers/fleet_history_range.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';
import 'vehicle_history_screen.dart';

/// Fleet reporting dashboard (rule 11).
class FleetReportsScreen extends ConsumerStatefulWidget {
  const FleetReportsScreen({super.key});

  @override
  ConsumerState<FleetReportsScreen> createState() => _FleetReportsScreenState();
}

class _FleetReportsScreenState extends ConsumerState<FleetReportsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewFleetReports)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fleet Reports')),
        body: const Center(child: Text('Access denied')),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Fleet Reports'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Vehicles'),
            Tab(text: 'Other Reports'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          const _VehiclesReportTab(),
          _otherReportsTab(context),
        ],
      ),
    );
  }

  Widget _otherReportsTab(BuildContext context) {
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

    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: reports.length,
      itemBuilder: (context, i) => _ReportTile(report: reports[i]),
    );
  }
}

// ── Vehicles Report Tab (live data from /fleet/reports/vehicles) ────────────

class _VehiclesReportTab extends ConsumerStatefulWidget {
  const _VehiclesReportTab();

  @override
  ConsumerState<_VehiclesReportTab> createState() => _VehiclesReportTabState();
}

class _VehiclesReportTabState extends ConsumerState<_VehiclesReportTab> {
  RangePreset _preset = RangePreset.thisWeek;
  late HistoryRange _range;
  DateTime? _customFrom;
  DateTime? _customTo;

  @override
  void initState() {
    super.initState();
    _range = resolveRange(_preset);
  }

  void _setPreset(RangePreset preset) {
    setState(() {
      _preset = preset;
      _range = resolveRange(preset, customFrom: _customFrom, customTo: _customTo);
    });
  }

  Future<void> _pickCustomRange() async {
    final now = DateTime.now();
    final from = await showAppDatePicker(
      context: context,
      initialDate: _customFrom ?? now,
      firstDate: DateTime(2020),
      lastDate: now,
      helpText: 'Start date',
    );
    if (from == null || !mounted) return;

    final to = await showAppDatePicker(
      context: context,
      initialDate: _customTo ?? now,
      firstDate: from,
      lastDate: now,
      helpText: 'End date',
    );
    if (to == null || !mounted) return;

    setState(() {
      _customFrom = from;
      _customTo = to;
      _preset = RangePreset.custom;
      _range = resolveRange(RangePreset.custom, customFrom: from, customTo: to);
    });
  }

  FleetReportQuery get _query => (range: _range, groupId: null, vehicleId: null);

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(fleetReportProvider(_query));

    return Column(
      children: [
        // Range chips
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              for (final p in RangePreset.values)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(rangePresetLabel(p)),
                    selected: _preset == p,
                    onSelected: (_) {
                      if (p == RangePreset.custom) {
                        _pickCustomRange();
                      } else {
                        _setPreset(p);
                      }
                    },
                  ),
                ),
            ],
          ),
        ),
        // Content
        Expanded(
          child: async.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Error: $e', textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: () => ref.invalidate(fleetReportProvider(_query)),
                    child: const Text('Retry'),
                  ),
                ],
              ),
            ),
            data: (report) {
              if (report.data.isEmpty) {
                return const Center(child: Text('No data for this range'));
              }
              return Column(
                children: [
                  // Totals card
                  _TotalsCard(totals: report.totals),
                  // Vehicle list
                  Expanded(
                    child: ListView.builder(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      itemCount: report.data.length,
                      itemBuilder: (context, i) => _VehicleReportCard(
                        row: report.data[i],
                        range: _range,
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }
}

class _TotalsCard extends StatelessWidget {
  final FleetReportTotals totals;

  const _TotalsCard({required this.totals});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat('#,##0.0');
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Fleet Totals', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 16,
              runSpacing: 4,
              children: [
                _SmallStat(label: 'Vehicles', value: '${totals.vehicles}'),
                _SmallStat(label: 'Trips', value: '${totals.trips}'),
                _SmallStat(label: 'Distance', value: '${fmt.format(totals.distanceKm)} km'),
                _SmallStat(label: 'Driving', value: durationText(totals.drivingSeconds)),
                if (totals.fuelLitres > 0) _SmallStat(label: 'Fuel', value: '${fmt.format(totals.fuelLitres)} L'),
                if (totals.chargingKwh > 0) _SmallStat(label: 'Charging', value: '${fmt.format(totals.chargingKwh)} kWh'),
                _SmallStat(label: 'Alerts', value: '${totals.alerts}'),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SmallStat extends StatelessWidget {
  final String label;
  final String value;

  const _SmallStat({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, style: GoogleFonts.inter(fontSize: 10, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        Text(value, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600)),
      ],
    );
  }
}

class _VehicleReportCard extends StatelessWidget {
  final FleetReportRow row;
  final HistoryRange range;

  const _VehicleReportCard({required this.row, required this.range});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat('#,##0.0');
    return Card(
      margin: const EdgeInsets.only(bottom: 6),
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => VehicleHistoryScreen(vehicleId: row.vehicleId),
          ),
        ),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      row.plate ?? 'Unknown',
                      style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    row.displayName,
                    style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 12,
                runSpacing: 4,
                children: [
                  _RowStat(icon: Icons.route, label: '${row.trips} trips'),
                  _RowStat(icon: Icons.straighten, label: '${fmt.format(row.distanceKm)} km'),
                  _RowStat(icon: Icons.timer_outlined, label: durationText(row.drivingSeconds)),
                  _RowStat(icon: Icons.speed, label: '${fmt.format(row.maxSpeed)} max'),
                  if (row.fuelLitres > 0)
                    _RowStat(icon: Icons.local_gas_station, label: '${fmt.format(row.fuelLitres)} L'),
                  if (row.alerts > 0)
                    _RowStat(
                      icon: Icons.warning_amber,
                      label: '${row.alerts}${row.seriousAlerts > 0 ? " (${row.seriousAlerts} serious)" : ""}',
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RowStat extends StatelessWidget {
  final IconData icon;
  final String label;

  const _RowStat({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
        SizedBox(width: 3),
        Text(label, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ],
    );
  }
}

// ── Coming Soon report tiles (unchanged) ────────────────────────────────────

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
              backgroundColor: Theme.of(context).colorScheme.secondaryContainer,
              child: Icon(report.icon, color: Theme.of(context).colorScheme.secondary, size: 22),
            ),
            title: Text(report.title, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
            subtitle: Text(report.description, style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            trailing: Icon(Icons.chevron_right, color: Theme.of(context).colorScheme.onSurfaceVariant),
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
                        color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.9),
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
