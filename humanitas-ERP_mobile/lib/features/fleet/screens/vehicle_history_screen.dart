import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/widgets/dual_date_picker.dart';
import '../helpers/fleet_history_range.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';

/// Vehicle history screen: summary cards, speed-coloured route map with
/// playback, and tabbed lists (timeline, trips, stops, fuel/charging, alerts,
/// geofences, by-day).
class VehicleHistoryScreen extends ConsumerStatefulWidget {
  final String vehicleId;
  final Vehicle? vehicle;

  const VehicleHistoryScreen({
    super.key,
    required this.vehicleId,
    this.vehicle,
  });

  @override
  ConsumerState<VehicleHistoryScreen> createState() => _VehicleHistoryScreenState();
}

class _VehicleHistoryScreenState extends ConsumerState<VehicleHistoryScreen> with TickerProviderStateMixin {
  RangePreset _preset = RangePreset.today;
  late HistoryRange _range;
  DateTime? _customFrom;
  DateTime? _customTo;

  late final TabController _tabController;
  final MapController _mapController = MapController();

  // Playback state
  bool _playing = false;
  int _playbackIndex = 0;
  int _playbackSpeed = 10;
  Timer? _playbackTimer;
  List<RoutePoint> _routePoints = [];

  // Trip route overlay
  RouteData? _tripRouteOverlay;
  bool _showingTripRoute = false;

  static const _defaultCenter = LatLng(9.02, 38.75);

  @override
  void initState() {
    super.initState();
    _range = resolveRange(_preset);
    _tabController = TabController(length: 7, vsync: this);
  }

  @override
  void dispose() {
    _playbackTimer?.cancel();
    _tabController.dispose();
    _mapController.dispose();
    super.dispose();
  }

  void _setPreset(RangePreset preset) {
    setState(() {
      _preset = preset;
      _range = resolveRange(preset, customFrom: _customFrom, customTo: _customTo);
      _stopPlayback();
      _tripRouteOverlay = null;
      _showingTripRoute = false;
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
      _stopPlayback();
      _tripRouteOverlay = null;
      _showingTripRoute = false;
    });
  }

  HistoryQuery get _query => (vehicleId: widget.vehicleId, range: _range);

  // ── Playback ──────────────────────────────────────────────────────────────

  void _startPlayback(List<RoutePoint> points) {
    if (points.isEmpty) return;
    _routePoints = points;
    if (_playbackIndex >= points.length) _playbackIndex = 0;
    setState(() => _playing = true);
    _schedulePlaybackTick();
  }

  void _schedulePlaybackTick() {
    _playbackTimer?.cancel();
    if (!_playing || _routePoints.isEmpty) return;
    final interval = Duration(milliseconds: (1000 ~/ _playbackSpeed).clamp(16, 1000));
    _playbackTimer = Timer.periodic(interval, (_) {
      if (!mounted) {
        _playbackTimer?.cancel();
        return;
      }
      if (_playbackIndex >= _routePoints.length - 1) {
        _stopPlayback();
        return;
      }
      setState(() => _playbackIndex++);
      final p = _routePoints[_playbackIndex];
      _mapController.move(LatLng(p.lat, p.lon), _mapController.camera.zoom);
    });
  }

  void _stopPlayback() {
    _playbackTimer?.cancel();
    if (mounted) setState(() => _playing = false);
  }

  void _togglePlayback(List<RoutePoint> points) {
    if (_playing) {
      _stopPlayback();
    } else {
      _startPlayback(points);
    }
  }

  // ── Map helpers ───────────────────────────────────────────────────────────

  void _fitBounds(RouteBounds? bounds) {
    if (bounds == null) {
      _mapController.move(_defaultCenter, 12);
      return;
    }
    final latLngBounds = LatLngBounds(
      LatLng(bounds.south, bounds.west),
      LatLng(bounds.north, bounds.east),
    );
    _mapController.fitCamera(
      CameraFit.bounds(bounds: latLngBounds, padding: const EdgeInsets.all(40)),
    );
  }

  void _panTo(double lat, double lon) {
    _mapController.move(LatLng(lat, lon), 16);
  }

  // ── Build ─────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final plate = widget.vehicle?.plate ?? 'Vehicle';

    return Scaffold(
      appBar: AppBar(
        title: Text('$plate History', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
      ),
      body: Column(
        children: [
          // Range chips
          _buildRangeChips(),
          // Everything else scrollable
          Expanded(
            child: _buildContent(),
          ),
        ],
      ),
    );
  }

  Widget _buildRangeChips() {
    return SingleChildScrollView(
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
    );
  }

  Widget _buildContent() {
    final summaryAsync = ref.watch(vehicleSummaryProvider(_query));
    final routeAsync = ref.watch(vehicleRouteProvider(_query));

    return summaryAsync.when(
      loading: () => Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, size: 48, color: Theme.of(context).colorScheme.error),
              const SizedBox(height: 12),
              Text('Could not load history', style: GoogleFonts.inter(fontWeight: FontWeight.w600)),
              const SizedBox(height: 4),
              Text(e.toString(), textAlign: TextAlign.center),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () {
                  ref.invalidate(vehicleSummaryProvider(_query));
                  ref.invalidate(vehicleRouteProvider(_query));
                },
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      ),
      data: (summary) {
        return NestedScrollView(
          headerSliverBuilder: (context, innerBoxIsScrolled) => [
            SliverToBoxAdapter(child: _buildSummaryCards(summary)),
            SliverToBoxAdapter(
              child: routeAsync.when(
                loading: () => const SizedBox(
                  height: 250,
                  child: Center(child: CircularProgressIndicator()),
                ),
                error: (e, _) => SizedBox(
                  height: 100,
                  child: Center(child: Text('Map error: $e')),
                ),
                data: (route) => _buildMap(route, summary),
              ),
            ),
            SliverToBoxAdapter(
              child: TabBar(
                controller: _tabController,
                isScrollable: true,
                tabs: const [
                  Tab(text: 'Timeline'),
                  Tab(text: 'Trips'),
                  Tab(text: 'Stops'),
                  Tab(text: 'Fuel / Charging'),
                  Tab(text: 'Alerts'),
                  Tab(text: 'Geofences'),
                  Tab(text: 'By day'),
                ],
              ),
            ),
          ],
          body: TabBarView(
            controller: _tabController,
            children: [
              _TimelineTab(query: _query, onPan: _panTo),
              _TripsTab(
                query: _query,
                onShowTrip: _showTripRoute,
                onResetRoute: _resetRoute,
                showingTrip: _showingTripRoute,
              ),
              _StopsTab(query: _query, onPan: _panTo),
              _FuelChargingTab(vehicleId: widget.vehicleId, range: _range, summary: summary),
              _AlertsTab(vehicleId: widget.vehicleId, range: _range),
              _GeofenceTab(query: _query, onPan: _panTo),
              _DaysTab(days: summary.days),
            ],
          ),
        );
      },
    );
  }

  // ── Summary cards ─────────────────────────────────────────────────────────

  Widget _buildSummaryCards(VehicleHistorySummary s) {
    final fmt = NumberFormat('#,##0.0');
    final cards = <Widget>[
      _SummaryCard(icon: Icons.straighten, label: 'Distance', value: '${fmt.format(s.distanceKm)} km'),
      _SummaryCard(icon: Icons.timer_outlined, label: 'Driving', value: durationText(s.drivingSeconds)),
      _SummaryCard(icon: Icons.pause_circle_outline, label: 'Idling', value: durationText(s.idleSeconds)),
      _SummaryCard(icon: Icons.local_parking, label: 'Parking', value: '${s.stops.parkingCount}x ${durationText(s.stops.parkingSeconds)}'),
      _SummaryCard(icon: Icons.route, label: 'Trips', value: '${s.tripCount}'),
      _SummaryCard(icon: Icons.speed, label: 'Max / Avg speed', value: '${fmt.format(s.maxSpeed)} / ${fmt.format(s.avgSpeed)} km/h'),
      if (!s.hideFuel)
        _SummaryCard(
          icon: Icons.local_gas_station,
          label: 'Fuel',
          value: '${fmt.format(s.fuelLitres)} L · ${fmt.format(s.fuelCost)} ETB'
              '${s.litresPer100km != null ? ' · ${fmt.format(s.litresPer100km!)} L/100km' : ''}',
        ),
      if (s.showCharging)
        _SummaryCard(
          icon: Icons.ev_station,
          label: 'Charging',
          value: '${fmt.format(s.chargingKwh)} kWh · ${fmt.format(s.chargingCost)} ETB'
              '${s.kwhPer100km != null ? ' · ${fmt.format(s.kwhPer100km!)} kWh/100km' : ''}',
        ),
      _SummaryCard(
        icon: Icons.warning_amber,
        label: 'Alerts',
        value: '${s.alerts.total}'
            '${s.alerts.critical > 0 ? ' (${s.alerts.critical} critical)' : ''}'
            '${s.alerts.high > 0 ? ' (${s.alerts.high} high)' : ''}',
      ),
      if (s.serviceCount > 0)
        _SummaryCard(icon: Icons.build, label: 'Services', value: '${s.serviceCount} · ${fmt.format(s.serviceCost)} ETB'),
      if (s.costsTotal > 0)
        _SummaryCard(icon: Icons.attach_money, label: 'Costs', value: '${fmt.format(s.costsTotal)} ETB'),
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: cards,
      ),
    );
  }

  // ── Map ───────────────────────────────────────────────────────────────────

  Widget _buildMap(RouteData route, VehicleHistorySummary summary) {
    final displayRoute = _showingTripRoute && _tripRouteOverlay != null
        ? _tripRouteOverlay!
        : route;

    if (displayRoute.totalPoints == 0 && route.totalPoints == 0) {
      return Container(
        height: 100,
        alignment: Alignment.center,
        child: Text(
          'No positions in this range',
          style: GoogleFonts.inter(color: Theme.of(context).colorScheme.onSurfaceVariant, fontSize: 13),
        ),
      );
    }

    final points = displayRoute.points;
    final stops = _showingTripRoute ? <HistoryStop>[] : route.stops;

    // Build speed-coloured polyline segments.
    final polylines = <Polyline>[];
    for (var i = 0; i + 1 < points.length; i++) {
      polylines.add(Polyline(
        points: [LatLng(points[i].lat, points[i].lon), LatLng(points[i + 1].lat, points[i + 1].lon)],
        color: speedColor(points[i].speed),
        strokeWidth: 3,
      ));
    }

    // Markers
    final markers = <Marker>[];

    // Start (green) and End (red)
    if (points.isNotEmpty) {
      markers.add(Marker(
        point: LatLng(points.first.lat, points.first.lon),
        width: 28,
        height: 28,
        child: const Tooltip(
          message: 'Start',
          child: Icon(Icons.trip_origin, color: AppColors.success, size: 24),
        ),
      ));
      markers.add(Marker(
        point: LatLng(points.last.lat, points.last.lon),
        width: 28,
        height: 28,
        child: Tooltip(
          message: 'End',
          child: Icon(Icons.location_on, color: Theme.of(context).colorScheme.error, size: 24),
        ),
      ));
    }

    // Stop markers
    for (final s in stops) {
      final isIdle = s.kind == 'idle';
      markers.add(Marker(
        point: LatLng(s.lat, s.lon),
        width: 28,
        height: 28,
        child: GestureDetector(
          onTap: () => _showStopSheet(context, s),
          child: Tooltip(
            message: '${isIdle ? "Idle" : "Parked"} ${durationText(s.durationSeconds)}',
            child: CircleAvatar(
              radius: 12,
              backgroundColor: isIdle ? AppColors.warning : Colors.blue,
              child: Text(
                isIdle ? 'I' : 'P',
                style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white),
              ),
            ),
          ),
        ),
      ));
    }

    // Playback vehicle marker
    if (_playing && _playbackIndex < _routePoints.length) {
      final p = _routePoints[_playbackIndex];
      markers.add(Marker(
        point: LatLng(p.lat, p.lon),
        width: 36,
        height: 36,
        child: Tooltip(
          message: '${p.speed.toStringAsFixed(0)} km/h',
          child: Icon(Icons.local_shipping, color: Theme.of(context).colorScheme.primary, size: 32),
        ),
      ));
    }

    return Column(
      children: [
        SizedBox(
          height: 280,
          child: FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: _defaultCenter,
              initialZoom: 12,
              onMapReady: () => _fitBounds(displayRoute.bounds),
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                userAgentPackageName: 'com.humanitas.erp',
              ),
              PolylineLayer(polylines: polylines),
              MarkerLayer(markers: markers),
            ],
          ),
        ),
        // Map controls: fit bounds, playback
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Row(
            children: [
              IconButton(
                tooltip: 'Fit to bounds',
                icon: const Icon(Icons.zoom_out_map, size: 20),
                onPressed: () => _fitBounds(displayRoute.bounds),
              ),
              const Spacer(),
              if (displayRoute.thinned)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Text(
                    'Thinned (${displayRoute.returnedPoints}/${displayRoute.totalPoints})',
                    style: GoogleFonts.inter(fontSize: 10, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ),
              // Speed chips
              for (final speed in [1, 10, 60])
                Padding(
                  padding: const EdgeInsets.only(right: 4),
                  child: ChoiceChip(
                    label: Text('x$speed', style: const TextStyle(fontSize: 11)),
                    selected: _playbackSpeed == speed,
                    onSelected: (_) {
                      setState(() => _playbackSpeed = speed);
                      if (_playing) _schedulePlaybackTick();
                    },
                    visualDensity: VisualDensity.compact,
                  ),
                ),
              FloatingActionButton.small(
                tooltip: _playing ? 'Pause playback' : 'Play route',
                heroTag: 'playback',
                onPressed: () => _togglePlayback(points),
                child: Icon(_playing ? Icons.pause : Icons.play_arrow),
              ),
            ],
          ),
        ),
        // Playback slider
        if (points.length > 1)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                if (_playbackIndex < points.length)
                  Text(
                    '${points[_playbackIndex].speed.toStringAsFixed(0)} km/h',
                    style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                Expanded(
                  child: Slider(
                    min: 0,
                    max: (points.length - 1).toDouble(),
                    value: _playbackIndex.toDouble().clamp(0, (points.length - 1).toDouble()),
                    onChanged: (v) {
                      setState(() => _playbackIndex = v.round());
                      if (_playbackIndex < points.length) {
                        final p = points[_playbackIndex];
                        _mapController.move(LatLng(p.lat, p.lon), _mapController.camera.zoom);
                      }
                    },
                  ),
                ),
                if (_playbackIndex < points.length)
                  Text(
                    _formatTime(points[_playbackIndex].t),
                    style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  String _formatTime(String isoString) {
    final dt = DateTime.tryParse(isoString)?.toLocal();
    if (dt == null) return '';
    return DateFormat('HH:mm:ss').format(dt);
  }

  void _showStopSheet(BuildContext context, HistoryStop stop) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        final isIdle = stop.kind == 'idle';
        return Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                isIdle ? 'Idling' : 'Parked',
                style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              Text('Duration: ${durationText(stop.durationSeconds)}'),
              Text('Start: ${_formatTime(stop.startTime)}'),
              Text('End: ${stop.ongoing ? "Ongoing" : _formatTime(stop.endTime)}'),
              Text('Location: ${stop.lat.toStringAsFixed(5)}, ${stop.lon.toStringAsFixed(5)}'),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  void _showTripRoute(String tripId) async {
    try {
      final route = await ref.read(fleetRepositoryProvider).getTripRoute(tripId);
      if (!mounted) return;
      setState(() {
        _tripRouteOverlay = route;
        _showingTripRoute = true;
        _stopPlayback();
      });
      _fitBounds(route.bounds);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not load trip route: $e')),
      );
    }
  }

  void _resetRoute() {
    setState(() {
      _tripRouteOverlay = null;
      _showingTripRoute = false;
    });
    final routeAsync = ref.read(vehicleRouteProvider(_query));
    routeAsync.whenData((route) => _fitBounds(route.bounds));
  }
}

// ── Summary Card Widget ─────────────────────────────────────────────────────

class _SummaryCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _SummaryCard({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 170,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            children: [
              Icon(icon, size: 18, color: Theme.of(context).colorScheme.primary),
              SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: GoogleFonts.inter(fontSize: 10, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                    const SizedBox(height: 2),
                    Text(
                      value,
                      style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ── Timeline Tab ────────────────────────────────────────────────────────────

class _TimelineTab extends ConsumerWidget {
  final HistoryQuery query;
  final void Function(double lat, double lon) onPan;

  const _TimelineTab({required this.query, required this.onPan});

  IconData _kindIcon(String kind) => switch (kind) {
        'trip' => Icons.route,
        'parking' => Icons.local_parking,
        'idle' => Icons.pause_circle_outline,
        'refuel' => Icons.local_gas_station,
        'charging' => Icons.ev_station,
        'alert' => Icons.warning_amber,
        'geofence' => Icons.fence,
        'service' => Icons.build,
        'cost' => Icons.attach_money,
        'incident' => Icons.report,
        _ => Icons.circle,
      };

  Color _kindColor(BuildContext context, String kind) => switch (kind) {
        'trip' => AppColors.success,
        'parking' => Colors.blue,
        'idle' => AppColors.warning,
        'refuel' => Colors.orange,
        'charging' => Colors.green,
        'alert' => Theme.of(context).colorScheme.error,
        'geofence' => Colors.purple,
        'service' => Theme.of(context).colorScheme.onPrimaryContainer,
        'cost' => Colors.teal,
        'incident' => Theme.of(context).colorScheme.error,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(vehicleTimelineProvider(query));

    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (timeline) {
        if (timeline.data.isEmpty) {
          return const Center(child: Text('No events in this range'));
        }
        return ListView.builder(
          padding: const EdgeInsets.all(12),
          itemCount: timeline.data.length,
          itemBuilder: (context, i) {
            final item = timeline.data[i];
            final dt = DateTime.tryParse(item.at)?.toLocal();
            final timeStr = dt != null
                ? (item.allDay ? DateFormat('dd MMM').format(dt) : DateFormat('dd MMM HH:mm').format(dt))
                : '';

            return Card(
              margin: const EdgeInsets.only(bottom: 6),
              child: ListTile(
                dense: true,
                leading: CircleAvatar(
                  radius: 16,
                  backgroundColor: _kindColor(context, item.kind).withValues(alpha: 0.15),
                  child: Icon(_kindIcon(item.kind), size: 16, color: _kindColor(context, item.kind)),
                ),
                title: Text(item.title, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500)),
                subtitle: Text(
                  [timeStr, if (item.detail != null) item.detail!].join(' · '),
                  style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
                trailing: item.lat != null && item.lon != null
                    ? IconButton(
                        tooltip: 'Show on map',
                        icon: const Icon(Icons.location_on, size: 18),
                        onPressed: () => onPan(item.lat!, item.lon!),
                      )
                    : null,
              ),
            );
          },
        );
      },
    );
  }
}

// ── Trips Tab ───────────────────────────────────────────────────────────────

class _TripsTab extends ConsumerWidget {
  final HistoryQuery query;
  final void Function(String tripId) onShowTrip;
  final VoidCallback onResetRoute;
  final bool showingTrip;

  const _TripsTab({
    required this.query,
    required this.onShowTrip,
    required this.onResetRoute,
    required this.showingTrip,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(tripPagesProvider(query.vehicleId));
    final fmt = NumberFormat('#,##0.0');

    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (page) {
        if (page.items.isEmpty) {
          return const Center(child: Text('No trips in this range'));
        }
        return Column(
          children: [
            if (showingTrip)
              Padding(
                padding: const EdgeInsets.all(8),
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.undo, size: 16),
                  label: const Text('Show whole range'),
                  onPressed: onResetRoute,
                ),
              ),
            Expanded(
              child: ListView.builder(
                padding: const EdgeInsets.all(12),
                itemCount: page.items.length,
                itemBuilder: (context, i) {
                  final trip = page.items[i];
                  final startStr = trip.startTime != null
                      ? DateFormat('dd MMM HH:mm').format(trip.startTime!)
                      : '';

                  return Card(
                    margin: const EdgeInsets.only(bottom: 6),
                    child: ListTile(
                      dense: true,
                      leading: const Icon(Icons.route, color: AppColors.success, size: 20),
                      title: Text(
                        '${fmt.format(trip.distanceKm)} km · ${trip.durationFormatted}',
                        style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500),
                      ),
                      subtitle: Text(
                        '$startStr · max ${fmt.format(trip.maxSpeed)} km/h',
                        style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                      ),
                      trailing: IconButton(
                        tooltip: 'Show trip on map',
                        icon: const Icon(Icons.map, size: 18),
                        onPressed: () => onShowTrip(trip.id),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        );
      },
    );
  }
}

// ── Stops Tab ───────────────────────────────────────────────────────────────

class _StopsTab extends ConsumerWidget {
  final HistoryQuery query;
  final void Function(double lat, double lon) onPan;

  const _StopsTab({required this.query, required this.onPan});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(vehicleStopsProvider(query));

    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (stopsData) {
        final s = stopsData.summary;
        return Column(
          children: [
            // Summary row
            Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _StatChip(label: 'Parking', value: '${s.parkingCount}x · ${durationText(s.parkingSeconds)}'),
                  _StatChip(label: 'Idle', value: '${s.idleCount}x · ${durationText(s.idleSeconds)}'),
                ],
              ),
            ),
            Expanded(
              child: stopsData.data.isEmpty
                  ? const Center(child: Text('No stops in this range'))
                  : ListView.builder(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      itemCount: stopsData.data.length,
                      itemBuilder: (context, i) {
                        final stop = stopsData.data[i];
                        final isIdle = stop.kind == 'idle';
                        final dt = DateTime.tryParse(stop.startTime)?.toLocal();
                        final timeStr = dt != null ? DateFormat('HH:mm').format(dt) : '';

                        return Card(
                          margin: const EdgeInsets.only(bottom: 4),
                          child: ListTile(
                            dense: true,
                            leading: CircleAvatar(
                              radius: 14,
                              backgroundColor: (isIdle ? AppColors.warning : Colors.blue).withValues(alpha: 0.15),
                              child: Text(
                                isIdle ? 'I' : 'P',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: isIdle ? AppColors.warning : Colors.blue,
                                ),
                              ),
                            ),
                            title: Text(
                              '${isIdle ? "Idle" : "Parked"} ${durationText(stop.durationSeconds)}${stop.ongoing ? " (ongoing)" : ""}',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500),
                            ),
                            subtitle: Text(timeStr, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                            trailing: IconButton(
                              tooltip: 'Show on map',
                              icon: const Icon(Icons.location_on, size: 16),
                              onPressed: () => onPan(stop.lat, stop.lon),
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        );
      },
    );
  }
}

// ── Fuel/Charging Tab ───────────────────────────────────────────────────────

class _FuelChargingTab extends ConsumerWidget {
  final String vehicleId;
  final HistoryRange range;
  final VehicleHistorySummary summary;

  const _FuelChargingTab({
    required this.vehicleId,
    required this.range,
    required this.summary,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fmt = NumberFormat('#,##0.0');

    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        if (!summary.hideFuel) ...[
          Text('Fuel', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _DetailRow(label: 'Fill-ups', value: '${summary.fuelCount}'),
                  _DetailRow(label: 'Litres', value: '${fmt.format(summary.fuelLitres)} L'),
                  _DetailRow(label: 'Cost', value: '${fmt.format(summary.fuelCost)} ETB'),
                  if (summary.litresPer100km != null)
                    _DetailRow(label: 'Consumption', value: '${fmt.format(summary.litresPer100km!)} L/100km'),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
        ],
        if (summary.showCharging) ...[
          Text('Charging', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _DetailRow(label: 'Sessions', value: '${summary.chargingCount}'),
                  _DetailRow(label: 'Energy', value: '${fmt.format(summary.chargingKwh)} kWh'),
                  _DetailRow(label: 'Cost', value: '${fmt.format(summary.chargingCost)} ETB'),
                  _DetailRow(label: 'Time', value: durationText(summary.chargingSeconds)),
                  if (summary.kwhPer100km != null)
                    _DetailRow(label: 'Consumption', value: '${fmt.format(summary.kwhPer100km!)} kWh/100km'),
                ],
              ),
            ),
          ),
        ],
        if (summary.hideFuel && !summary.showCharging)
          const Center(child: Padding(
            padding: EdgeInsets.all(24),
            child: Text('No fuel or charging data'),
          )),
      ],
    );
  }
}

// ── Alerts Tab ──────────────────────────────────────────────────────────────

class _AlertsTab extends ConsumerWidget {
  final String vehicleId;
  final HistoryRange range;

  const _AlertsTab({required this.vehicleId, required this.range});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Use the paged alerts provider filtered to this vehicle
    final async = ref.watch(alertPagesProvider);

    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (page) {
        final vehicleAlerts = page.items.where((a) => a.vehicleId == vehicleId).toList();
        if (vehicleAlerts.isEmpty) {
          return const Center(child: Text('No alerts in this range'));
        }
        return ListView.builder(
          padding: const EdgeInsets.all(12),
          itemCount: vehicleAlerts.length,
          itemBuilder: (context, i) {
            final alert = vehicleAlerts[i];
            return Card(
              margin: const EdgeInsets.only(bottom: 6),
              child: ListTile(
                dense: true,
                leading: CircleAvatar(
                  radius: 14,
                  backgroundColor: Color(alert.severityColor).withValues(alpha: 0.15),
                  child: Icon(Icons.warning_amber, size: 14, color: Color(alert.severityColor)),
                ),
                title: Text(
                  alert.message,
                  style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(
                  '${alert.severity} · ${alert.alertType}'
                  '${alert.createdAt != null ? ' · ${DateFormat("dd MMM HH:mm").format(alert.createdAt!)}' : ''}',
                  style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

// ── Geofence Tab ────────────────────────────────────────────────────────────

class _GeofenceTab extends ConsumerWidget {
  final HistoryQuery query;
  final void Function(double lat, double lon) onPan;

  const _GeofenceTab({required this.query, required this.onPan});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(vehicleGeofenceEventsProvider(query));

    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Error: $e')),
      data: (resp) {
        if (resp.data.isEmpty) {
          return const Center(child: Text('No geofence events in this range'));
        }
        return ListView.builder(
          padding: const EdgeInsets.all(12),
          itemCount: resp.data.length,
          itemBuilder: (context, i) {
            final ev = resp.data[i];
            final dt = DateTime.tryParse(ev.occurredAt)?.toLocal();
            final timeStr = dt != null ? DateFormat('dd MMM HH:mm').format(dt) : '';
            final isEnter = ev.eventType == 'enter';

            return Card(
              margin: const EdgeInsets.only(bottom: 4),
              child: ListTile(
                dense: true,
                leading: Icon(
                  isEnter ? Icons.login : Icons.logout,
                  size: 18,
                  color: isEnter ? AppColors.success : Theme.of(context).colorScheme.error,
                ),
                title: Text(
                  '${isEnter ? "Entered" : "Left"} ${ev.geofenceName ?? "geofence"}',
                  style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500),
                ),
                subtitle: Text(
                  '$timeStr · ${ev.speed.toStringAsFixed(0)} km/h',
                  style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
                trailing: IconButton(
                  tooltip: 'Show on map',
                  icon: const Icon(Icons.location_on, size: 16),
                  onPressed: () => onPan(ev.lat, ev.lon),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

// ── Days Tab ────────────────────────────────────────────────────────────────

class _DaysTab extends StatelessWidget {
  final List<DayRow> days;

  const _DaysTab({required this.days});

  @override
  Widget build(BuildContext context) {
    if (days.isEmpty) {
      return const Center(child: Text('No daily data'));
    }
    final fmt = NumberFormat('#,##0.0');

    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: days.length,
      itemBuilder: (context, i) {
        final d = days[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 6),
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(d.day, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 16,
                  runSpacing: 4,
                  children: [
                    _DayStat(icon: Icons.route, label: '${d.trips} trips'),
                    _DayStat(icon: Icons.straighten, label: '${fmt.format(d.distanceKm)} km'),
                    _DayStat(icon: Icons.timer_outlined, label: durationText(d.drivingSeconds)),
                    if (d.fuelLitres > 0) _DayStat(icon: Icons.local_gas_station, label: '${fmt.format(d.fuelLitres)} L'),
                    if (d.chargingKwh > 0) _DayStat(icon: Icons.ev_station, label: '${fmt.format(d.chargingKwh)} kWh'),
                    if (d.alerts > 0) _DayStat(icon: Icons.warning_amber, label: '${d.alerts} alerts'),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _DayStat extends StatelessWidget {
  final IconData icon;
  final String label;

  const _DayStat({required this.icon, required this.label});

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

// ── Shared small widgets ────────────────────────────────────────────────────

class _StatChip extends StatelessWidget {
  final String label;
  final String value;

  const _StatChip({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        const SizedBox(height: 2),
        Text(value, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600)),
      ],
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;

  const _DetailRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          SizedBox(
            width: 100,
            child: Text(label, style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
          Expanded(
            child: Text(value, style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500)),
          ),
        ],
      ),
    );
  }
}
