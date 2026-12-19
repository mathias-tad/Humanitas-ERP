import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../helpers/fleet_history_range.dart';
import '../models/fleet_models.dart';

class FleetApiException implements Exception {
  final String message;
  const FleetApiException(this.message);
  @override
  String toString() => message;
}

/// Fleet Management API repository.
class FleetRepository {
  final ApiClient _apiClient;
  FleetRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError ||
        e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw FleetApiException(message);
  }

  // ── Vehicles ───────────────────────────────────────────────────────────────

  Future<VehiclePage> getVehicles({
    int page = 1,
    int limit = 40,
    String search = '',
    String? status,
    String? powertrain,
    String? typeId,
    String? groupId,
  }) async {
    try {
      final res = await _apiClient.dio.get('/fleet/vehicles', queryParameters: {
        'page': page,
        'limit': limit,
        if (search.isNotEmpty) 'search': search,
        'status': ?status,
        'powertrain': ?powertrain,
        'type_id': ?typeId,
        'group_id': ?groupId,
      });
      return VehiclePage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicles');
    }
  }

  Future<Vehicle> getVehicle(String id) async {
    try {
      final res = await _apiClient.dio.get('/fleet/vehicles/$id');
      return Vehicle.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle');
    }
  }

  Future<Vehicle> createVehicle(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/fleet/vehicles', data: data);
      return Vehicle.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create vehicle');
    }
  }

  Future<Vehicle> updateVehicle(String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.patch('/fleet/vehicles/$id', data: data);
      return Vehicle.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update vehicle');
    }
  }

  Future<void> archiveVehicle(String id, String reason) async {
    try {
      await _apiClient.dio.post('/fleet/vehicles/$id/archive', data: {
        'reason': reason,
      });
    } on DioException catch (e) {
      _fail(e, 'Could not archive vehicle');
    }
  }

  Future<void> restoreVehicle(String id) async {
    try {
      await _apiClient.dio.post('/fleet/vehicles/$id/restore');
    } on DioException catch (e) {
      _fail(e, 'Could not restore vehicle');
    }
  }

  // ── Drivers ────────────────────────────────────────────────────────────────

  Future<DriverPage> getDrivers({int page = 1, int limit = 40, String search = ''}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/drivers', queryParameters: {
        'page': page,
        'limit': limit,
        if (search.isNotEmpty) 'search': search,
      });
      return DriverPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load drivers');
    }
  }

  Future<FleetDriver> getDriver(String id) async {
    try {
      final res = await _apiClient.dio.get('/fleet/drivers/$id');
      return FleetDriver.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load driver');
    }
  }

  Future<FleetDriver> createDriver(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/fleet/drivers', data: data);
      return FleetDriver.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create driver');
    }
  }

  // ── GPS Devices (managed, /fleet/devices) ─────────────────────────────────

  /// Lists managed devices. [stage] can be 'pending', 'authorized', 'unbound',
  /// 'revoked', or null for all.
  Future<GpsDevicePage> getGpsDevices({
    int page = 1,
    int limit = 40,
    String? stage,
  }) async {
    try {
      final res = await _apiClient.dio.get('/fleet/devices', queryParameters: {
        'page': page,
        'limit': limit,
        'stage': ?stage,
      });
      return GpsDevicePage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load GPS devices');
    }
  }

  /// Lists unclaimed devices (plain array, not paged).
  Future<List<UnclaimedDevice>> getUnclaimedDevices() async {
    try {
      final res = await _apiClient.dio.get('/fleet/devices/unclaimed');
      final list = res.data is List ? res.data as List : const [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(UnclaimedDevice.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load unclaimed devices');
    }
  }

  Future<GpsDevice> claimDevice(String imei) async {
    try {
      final res = await _apiClient.dio.post('/fleet/devices/claim', data: {
        'imei': imei,
      });
      return GpsDevice.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not claim device');
    }
  }

  /// Add a device by hand (IMEI, model, SIM); returns its id. It is registered to this company at once.
  Future<String> addGpsDevice(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/fleet/gps-devices', data: data);
      return (res.data as Map<String, dynamic>)['id'] as String;
    } on DioException catch (e) {
      _fail(e, 'Could not add the device');
    }
  }

  Future<GpsDevice> authorizeDevice(String id) async {
    try {
      final res = await _apiClient.dio.post('/fleet/devices/$id/authorize');
      return GpsDevice.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not authorize device');
    }
  }

  Future<GpsDevice> revokeDevice(String id) async {
    try {
      final res = await _apiClient.dio.post('/fleet/devices/$id/revoke');
      return GpsDevice.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not revoke device');
    }
  }

  Future<GpsDevice> bindDevice(String id, String vehicleId) async {
    try {
      final res = await _apiClient.dio.post('/fleet/devices/$id/bind', data: {
        'vehicle_id': vehicleId,
      });
      return GpsDevice.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not bind device to vehicle');
    }
  }

  Future<void> unbindDevice(String id) async {
    try {
      await _apiClient.dio.post('/fleet/devices/$id/unbind');
    } on DioException catch (e) {
      _fail(e, 'Could not unbind device');
    }
  }

  Future<void> deleteDevice(String id) async {
    try {
      await _apiClient.dio.delete('/fleet/devices/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete device');
    }
  }

  // ── Fuel Logs ──────────────────────────────────────────────────────────────

  Future<FuelLogPage> getFuelLogs({String? vehicleId, int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/fuel-logs', queryParameters: {
        'page': page,
        'limit': limit,
        'vehicle_id': ?vehicleId,
      });
      return FuelLogPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load fuel logs');
    }
  }

  Future<FuelLog> createFuelLog(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/fleet/fuel-logs', data: data);
      return FuelLog.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create fuel log');
    }
  }

  // ── Maintenance ────────────────────────────────────────────────────────────

  Future<MaintenancePlanPage> getMaintenancePlans({String? vehicleId, int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/maintenance', queryParameters: {
        'page': page,
        'limit': limit,
        'vehicle_id': ?vehicleId,
      });
      return MaintenancePlanPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load maintenance plans');
    }
  }

  Future<void> createServiceLog(Map<String, dynamic> data) async {
    try {
      await _apiClient.dio.post('/fleet/service-logs', data: data);
    } on DioException catch (e) {
      _fail(e, 'Could not create service log');
    }
  }

  // ── Alerts ─────────────────────────────────────────────────────────────────

  Future<AlertPage> getAlerts({
    int page = 1,
    int limit = 40,
    String? severity,
    String? status,
  }) async {
    try {
      final res = await _apiClient.dio.get('/fleet/alerts', queryParameters: {
        'page': page,
        'limit': limit,
        'severity': ?severity,
        'status': ?status,
      });
      return AlertPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load alerts');
    }
  }

  Future<void> acknowledgeAlert(String id) async {
    try {
      await _apiClient.dio.post('/fleet/alerts/$id/acknowledge');
    } on DioException catch (e) {
      _fail(e, 'Could not acknowledge alert');
    }
  }

  Future<void> resolveAlert(String id) async {
    try {
      await _apiClient.dio.post('/fleet/alerts/$id/resolve');
    } on DioException catch (e) {
      _fail(e, 'Could not resolve alert');
    }
  }

  // ── Trips ──────────────────────────────────────────────────────────────────

  Future<TripPage> getTrips({String? vehicleId, int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/trips', queryParameters: {
        'page': page,
        'limit': limit,
        'vehicle_id': ?vehicleId,
      });
      return TripPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load trips');
    }
  }

  // ── Geofences ──────────────────────────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getGeofences() async {
    try {
      final res = await _apiClient.dio.get('/fleet/geofences');
      final list = res.data is List
          ? res.data as List
          : (res.data is Map ? ((res.data as Map)['data'] as List?) ?? const [] : const []);
      return list.whereType<Map<String, dynamic>>().toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load geofences');
    }
  }

  // ── Dashboard ──────────────────────────────────────────────────────────────

  Future<FleetDashboardStats> getDashboard() async {
    try {
      final res = await _apiClient.dio.get('/fleet/dashboard');
      return FleetDashboardStats.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load fleet dashboard');
    }
  }

  // ── Live Map (/fleet/live-map returns plain array, not paged) ─────────────

  Future<List<VehicleState>> getLiveMap() async {
    try {
      final res = await _apiClient.dio.get('/fleet/live-map');
      final list = res.data is List
          ? res.data as List
          : (res.data is Map ? ((res.data as Map)['data'] as List?) ?? const [] : const []);
      return list
          .whereType<Map<String, dynamic>>()
          .map(VehicleState.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle states');
    }
  }

  // ── Settings ───────────────────────────────────────────────────────────────

  /// GET /fleet/settings returns a flat {key: value} object.
  Future<Map<String, dynamic>> getSettings() async {
    try {
      final res = await _apiClient.dio.get('/fleet/settings');
      return res.data is Map ? Map<String, dynamic>.from(res.data as Map) : const {};
    } on DioException catch (e) {
      _fail(e, 'Could not load fleet settings');
    }
  }

  /// PUT /fleet/settings with {key, value}.
  Future<void> updateSetting(String key, dynamic value) async {
    try {
      await _apiClient.dio.put('/fleet/settings', data: {
        'key': key,
        'value': value,
      });
    } on DioException catch (e) {
      _fail(e, 'Could not update fleet setting');
    }
  }

  // ── Rental Bookings (/fleet/rental/bookings) ─────────────────────────────

  Future<RentalBookingPage> getRentalBookings({int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/rental/bookings', queryParameters: {
        'page': page,
        'limit': limit,
      });
      return RentalBookingPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load rental bookings');
    }
  }

  Future<RentalBooking> createBooking(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/fleet/rental/bookings', data: data);
      return RentalBooking.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create booking');
    }
  }

  // ── Rental Inspections (/fleet/rental/inspections) ────────────────────────

  Future<void> createInspection(Map<String, dynamic> data) async {
    try {
      await _apiClient.dio.post('/fleet/rental/inspections', data: data);
    } on DioException catch (e) {
      _fail(e, 'Could not create inspection');
    }
  }

  // ── Rental Timesheets (/fleet/rental/timesheets) ──────────────────────────

  Future<Map<String, dynamic>> getTimesheets({int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/rental/timesheets', queryParameters: {
        'page': page,
        'limit': limit,
      });
      return res.data is Map ? Map<String, dynamic>.from(res.data as Map) : const {};
    } on DioException catch (e) {
      _fail(e, 'Could not load timesheets');
    }
  }

  Future<void> approveTimesheet(String id) async {
    try {
      await _apiClient.dio.post('/fleet/rental/timesheets/$id/approve');
    } on DioException catch (e) {
      _fail(e, 'Could not approve timesheet');
    }
  }

  // ── Vehicle History ───────────────────────────────────────────────────────

  Map<String, dynamic> _rangeParams(HistoryRange range) => {
        'from': range.from,
        'to': range.to,
        'tz': range.tz,
      };

  Future<VehicleHistorySummary> getVehicleSummary(String vehicleId, HistoryRange range) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/vehicles/$vehicleId/history/summary',
        queryParameters: _rangeParams(range),
      );
      return VehicleHistorySummary.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle summary');
    }
  }

  Future<RouteData> getVehicleRoute(String vehicleId, HistoryRange range, {int maxPoints = 2000}) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/vehicles/$vehicleId/history/route',
        queryParameters: {..._rangeParams(range), 'max_points': maxPoints},
      );
      return RouteData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle route');
    }
  }

  Future<StopsData> getVehicleStops(String vehicleId, HistoryRange range) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/vehicles/$vehicleId/history/stops',
        queryParameters: _rangeParams(range),
      );
      return StopsData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle stops');
    }
  }

  Future<TimelineData> getVehicleTimeline(String vehicleId, HistoryRange range, {int limit = 300}) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/vehicles/$vehicleId/history/timeline',
        queryParameters: {..._rangeParams(range), 'limit': limit},
      );
      return TimelineData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vehicle timeline');
    }
  }

  Future<GeofenceEventResponse> getVehicleGeofenceEvents(String vehicleId, HistoryRange range) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/vehicles/$vehicleId/history/geofence-events',
        queryParameters: _rangeParams(range),
      );
      return GeofenceEventResponse.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load geofence events');
    }
  }

  Future<RouteData> getTripRoute(String tripId, {int maxPoints = 2000}) async {
    try {
      final res = await _apiClient.dio.get(
        '/fleet/trips/$tripId/route',
        queryParameters: {'max_points': maxPoints},
      );
      return RouteData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load trip route');
    }
  }

  Future<FleetReportData> getFleetReport(HistoryRange range, {String? groupId, String? vehicleId}) async {
    try {
      final res = await _apiClient.dio.get('/fleet/reports/vehicles', queryParameters: {
        ..._rangeParams(range),
        'group_id': ?groupId,
        'vehicle_id': ?vehicleId,
      });
      return FleetReportData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load fleet report');
    }
  }
}
