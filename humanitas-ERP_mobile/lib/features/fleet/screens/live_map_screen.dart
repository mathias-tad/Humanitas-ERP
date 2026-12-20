import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';

/// Full-screen live map showing vehicle positions with auto-refresh.
class LiveMapScreen extends ConsumerStatefulWidget {
  const LiveMapScreen({super.key});

  @override
  ConsumerState<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends ConsumerState<LiveMapScreen> {
  final MapController _mapController = MapController();
  Timer? _refreshTimer;
  List<VehicleState> _states = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchStates();
    _refreshTimer = Timer.periodic(const Duration(seconds: 10), (_) => _fetchStates());
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _fetchStates() async {
    try {
      final states = await ref.read(fleetRepositoryProvider).getLiveMap();
      if (!mounted) return;
      setState(() {
        _states = states;
        _loading = false;
        _error = null;
      });
      _fitBounds();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  void _fitBounds() {
    final points = _states
        .where((s) => s.lat != 0 || s.lon != 0)
        .map((s) => LatLng(s.lat, s.lon))
        .toList();

    if (points.isEmpty) {
      // Default to Addis Ababa
      _mapController.move(const LatLng(9.02, 38.75), 12);
      return;
    }

    if (points.length == 1) {
      _mapController.move(points.first, 15);
      return;
    }

    final bounds = LatLngBounds.fromPoints(points);
    _mapController.fitCamera(
      CameraFit.bounds(bounds: bounds, padding: const EdgeInsets.all(50)),
    );
  }

  Color _statusColor(String status) => switch (status) {
        'moving' => AppColors.success,
        'idle' => AppColors.warning,
        'parked' => Colors.blue,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  void _showVehicleSheet(VehicleState vs) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        final sheetColorScheme = Theme.of(ctx).colorScheme;
        return Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 12,
                    height: 12,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: _statusColor(vs.status),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Text(
                    vs.plate ?? 'Unknown',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: _statusColor(vs.status).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      vs.status.toUpperCase(),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: _statusColor(vs.status),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              _infoRow(sheetColorScheme, Icons.speed, 'Speed', '${vs.speed.toStringAsFixed(1)} km/h'),
              if (vs.address != null)
                _infoRow(sheetColorScheme, Icons.location_on_outlined, 'Address', vs.address!),
              if (vs.driverName != null)
                _infoRow(sheetColorScheme, Icons.person_outline, 'Driver', vs.driverName!),
              _infoRow(sheetColorScheme, Icons.vpn_key_outlined, 'Ignition', vs.ignition ? 'On' : 'Off'),
              if (vs.fuelLevel != null)
                _infoRow(sheetColorScheme, Icons.local_gas_station_outlined, 'Fuel', '${vs.fuelLevel!.toStringAsFixed(0)}%'),
              if (vs.batteryLevel != null)
                _infoRow(sheetColorScheme, Icons.battery_std_outlined, 'Battery', '${vs.batteryLevel!.toStringAsFixed(0)}%'),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  Widget _infoRow(ColorScheme colorScheme, IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Icon(icon, size: 18, color: Theme.of(context).colorScheme.onSurfaceVariant),
          SizedBox(width: 10),
          Text(
            '$label: ',
            style: TextStyle(
              fontSize: 13,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w500,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _states.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Live Map')),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_error != null && _states.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: Text('Live Map')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.error_outline, size: 48, color: Theme.of(context).colorScheme.error),
                const SizedBox(height: 12),
                Text(_error!, textAlign: TextAlign.center),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: _fetchStates,
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final markers = <Marker>[];
    for (final vs in _states) {
      if (vs.lat == 0 && vs.lon == 0) continue;
      markers.add(
        Marker(
          point: LatLng(vs.lat, vs.lon),
          width: 90,
          height: 40,
          child: GestureDetector(
            onTap: () => _showVehicleSheet(vs),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(4),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.2),
                        blurRadius: 4,
                        offset: const Offset(0, 1),
                      ),
                    ],
                  ),
                  child: Text(
                    vs.plate ?? '?',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      color: _statusColor(vs.status),
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Icon(
                  Icons.local_shipping,
                  size: 22,
                  color: _statusColor(vs.status),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Live Map'),
        actions: [
          IconButton(
            tooltip: 'Refresh positions',
            icon: const Icon(Icons.refresh),
            onPressed: _fetchStates,
          ),
        ],
      ),
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: const LatLng(9.02, 38.75),
              initialZoom: 12,
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                userAgentPackageName: 'com.humanitas.erp',
              ),
              MarkerLayer(markers: markers),
            ],
          ),
          // Legend
          Positioned(
            right: 12,
            bottom: 12,
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _legendItem(AppColors.success, 'Moving'),
                    _legendItem(AppColors.warning, 'Idle'),
                    _legendItem(Colors.blue, 'Parked'),
                    _legendItem(Theme.of(context).colorScheme.onSurfaceVariant, 'Offline'),
                  ],
                ),
              ),
            ),
          ),
          // Vehicle count
          Positioned(
            left: 12,
            bottom: 12,
            child: Card(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Text(
                  '${_states.length} vehicles',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _legendItem(Color color, String label) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 10,
            height: 10,
            decoration: BoxDecoration(shape: BoxShape.circle, color: color),
          ),
          const SizedBox(width: 6),
          Text(label, style: const TextStyle(fontSize: 11)),
        ],
      ),
    );
  }
}
