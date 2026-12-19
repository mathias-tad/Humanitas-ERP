import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../helpers/fleet_history_range.dart';
import '../models/fleet_models.dart';
import '../repositories/fleet_repository.dart';

final fleetRepositoryProvider = Provider<FleetRepository>(
  (ref) => FleetRepository(ref.watch(apiClientProvider)),
);

// ── Vehicles ─────────────────────────────────────────────────────────────────

class VehiclePager extends StateNotifier<AsyncValue<VehiclePage>> {
  final FleetRepository _repo;
  final ({String search, String? status, String? powertrain}) _query;
  bool _loadingMore = false;

  VehiclePager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.getVehicles(search: _query.search, status: _query.status, powertrain: _query.powertrain),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getVehicles(
        search: _query.search,
        status: _query.status,
        powertrain: _query.powertrain,
        page: current.page + 1,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final vehiclePagesProvider = StateNotifierProvider.autoDispose
    .family<VehiclePager, AsyncValue<VehiclePage>, ({String search, String? status, String? powertrain})>(
  (ref, q) => VehiclePager(ref.watch(fleetRepositoryProvider), q),
);

final vehicleDetailProvider = FutureProvider.autoDispose.family<Vehicle, String>(
  (ref, id) => ref.watch(fleetRepositoryProvider).getVehicle(id),
);

// ── Drivers ──────────────────────────────────────────────────────────────────

class DriverPager extends StateNotifier<AsyncValue<DriverPage>> {
  final FleetRepository _repo;
  final String _search;
  bool _loadingMore = false;

  DriverPager(this._repo, this._search) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.getDrivers(search: _search));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getDrivers(search: _search, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final driverPagesProvider = StateNotifierProvider.autoDispose
    .family<DriverPager, AsyncValue<DriverPage>, String>(
  (ref, search) => DriverPager(ref.watch(fleetRepositoryProvider), search),
);

// ── GPS Devices ──────────────────────────────────────────────────────────────

/// Managed devices by stage ('pending', 'authorized', 'unbound', 'revoked').
final gpsDevicesProvider = FutureProvider.autoDispose.family<GpsDevicePage, String?>(
  (ref, stage) => ref.watch(fleetRepositoryProvider).getGpsDevices(stage: stage),
);

/// Unclaimed devices (plain array from /fleet/devices/unclaimed).
final unclaimedDevicesProvider = FutureProvider.autoDispose<List<UnclaimedDevice>>(
  (ref) => ref.watch(fleetRepositoryProvider).getUnclaimedDevices(),
);

// ── Fuel Logs ────────────────────────────────────────────────────────────────

class FuelLogPager extends StateNotifier<AsyncValue<FuelLogPage>> {
  final FleetRepository _repo;
  final String _vehicleId;
  bool _loadingMore = false;

  FuelLogPager(this._repo, this._vehicleId) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.getFuelLogs(vehicleId: _vehicleId));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getFuelLogs(vehicleId: _vehicleId, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final fuelLogPagesProvider = StateNotifierProvider.autoDispose
    .family<FuelLogPager, AsyncValue<FuelLogPage>, String>(
  (ref, vehicleId) => FuelLogPager(ref.watch(fleetRepositoryProvider), vehicleId),
);

// ── Maintenance Plans ────────────────────────────────────────────────────────

class MaintenancePlanPager extends StateNotifier<AsyncValue<MaintenancePlanPage>> {
  final FleetRepository _repo;
  final String _vehicleId;
  bool _loadingMore = false;

  MaintenancePlanPager(this._repo, this._vehicleId) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.getMaintenancePlans(vehicleId: _vehicleId),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getMaintenancePlans(
        vehicleId: _vehicleId,
        page: current.page + 1,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final maintenancePlanPagesProvider = StateNotifierProvider.autoDispose
    .family<MaintenancePlanPager, AsyncValue<MaintenancePlanPage>, String>(
  (ref, vehicleId) => MaintenancePlanPager(ref.watch(fleetRepositoryProvider), vehicleId),
);

// ── Alerts ───────────────────────────────────────────────────────────────────

class AlertPager extends StateNotifier<AsyncValue<AlertPage>> {
  final FleetRepository _repo;
  bool _loadingMore = false;

  AlertPager(this._repo) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.getAlerts(status: 'active'));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getAlerts(status: 'active', page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final alertPagesProvider = StateNotifierProvider.autoDispose<AlertPager, AsyncValue<AlertPage>>(
  (ref) => AlertPager(ref.watch(fleetRepositoryProvider)),
);

// ── Trips ────────────────────────────────────────────────────────────────────

class TripPager extends StateNotifier<AsyncValue<TripPage>> {
  final FleetRepository _repo;
  final String _vehicleId;
  bool _loadingMore = false;

  TripPager(this._repo, this._vehicleId) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.getTrips(vehicleId: _vehicleId));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getTrips(vehicleId: _vehicleId, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final tripPagesProvider = StateNotifierProvider.autoDispose
    .family<TripPager, AsyncValue<TripPage>, String>(
  (ref, vehicleId) => TripPager(ref.watch(fleetRepositoryProvider), vehicleId),
);

// ── Dashboard ────────────────────────────────────────────────────────────────

final fleetDashboardProvider = FutureProvider.autoDispose<FleetDashboardStats>(
  (ref) => ref.watch(fleetRepositoryProvider).getDashboard(),
);

// ── Live Map ────────────────────────────────────────────────────────────────

final liveMapProvider = FutureProvider.autoDispose<List<VehicleState>>(
  (ref) => ref.watch(fleetRepositoryProvider).getLiveMap(),
);

// ── Rental Bookings ──────────────────────────────────────────────────────────

class RentalBookingPager extends StateNotifier<AsyncValue<RentalBookingPage>> {
  final FleetRepository _repo;
  bool _loadingMore = false;

  RentalBookingPager(this._repo) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.getRentalBookings());
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.getRentalBookings(page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // keep what we have
    } finally {
      _loadingMore = false;
    }
  }
}

final rentalBookingPagesProvider =
    StateNotifierProvider.autoDispose<RentalBookingPager, AsyncValue<RentalBookingPage>>(
  (ref) => RentalBookingPager(ref.watch(fleetRepositoryProvider)),
);

// ── Rental Timesheets ────────────────────────────────────────────────────────

final rentalTimesheetsProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
  (ref) => ref.watch(fleetRepositoryProvider).getTimesheets(),
);

// ── Vehicle History ─────────────────────────────────────────────────────────

/// Parameter record for history queries keyed by vehicle id and range.
typedef HistoryQuery = ({String vehicleId, HistoryRange range});

/// Parameter for fleet report query keyed by range and optional filters.
typedef FleetReportQuery = ({HistoryRange range, String? groupId, String? vehicleId});

final vehicleSummaryProvider = FutureProvider.autoDispose.family<VehicleHistorySummary, HistoryQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getVehicleSummary(q.vehicleId, q.range),
);

final vehicleRouteProvider = FutureProvider.autoDispose.family<RouteData, HistoryQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getVehicleRoute(q.vehicleId, q.range),
);

final vehicleStopsProvider = FutureProvider.autoDispose.family<StopsData, HistoryQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getVehicleStops(q.vehicleId, q.range),
);

final vehicleTimelineProvider = FutureProvider.autoDispose.family<TimelineData, HistoryQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getVehicleTimeline(q.vehicleId, q.range),
);

final vehicleGeofenceEventsProvider = FutureProvider.autoDispose.family<GeofenceEventResponse, HistoryQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getVehicleGeofenceEvents(q.vehicleId, q.range),
);

final tripRouteProvider = FutureProvider.autoDispose.family<RouteData, String>(
  (ref, tripId) => ref.watch(fleetRepositoryProvider).getTripRoute(tripId),
);

final fleetReportProvider = FutureProvider.autoDispose.family<FleetReportData, FleetReportQuery>(
  (ref, q) => ref.watch(fleetRepositoryProvider).getFleetReport(q.range, groupId: q.groupId, vehicleId: q.vehicleId),
);
