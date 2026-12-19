import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/fleet/models/fleet_models.dart';

void main() {
  group('Vehicle.fromJson', () {
    test('parses all fields', () {
      final v = Vehicle.fromJson({
        'id': '1',
        'type_id': 't1',
        'type_name': 'Truck',
        'type_icon': 'truck',
        'plate': 'AA-12345',
        'vin': 'WBA3A5G50DNP26082',
        'engine_number': 'EN123',
        'make': 'Toyota',
        'model': 'Hilux',
        'year': 2022,
        'color': 'White',
        'seats': 5,
        'payload_kg': 1200.5,
        'powertrain': 'diesel',
        'tank_capacity_litres': 80,
        'battery_capacity_kwh': null,
        'tyre_size': '265/60R18',
        'meter_type': 'odometer',
        'current_odometer_km': 45230.5,
        'current_engine_hours': 1200,
        'status': 'active',
        'archive_reason': null,
        'driver_name': 'Abebe Kebede',
        'group_name': 'Logistics',
        'branch_id': 'b1',
        'company_id': 'c1',
      });

      expect(v.id, '1');
      expect(v.typeName, 'Truck');
      expect(v.plate, 'AA-12345');
      expect(v.vin, 'WBA3A5G50DNP26082');
      expect(v.make, 'Toyota');
      expect(v.model, 'Hilux');
      expect(v.year, 2022);
      expect(v.seats, 5);
      expect(v.payloadKg, 1200.5);
      expect(v.powertrain, 'diesel');
      expect(v.tankCapacityLitres, 80);
      expect(v.batteryCapacityKwh, isNull);
      expect(v.currentOdometerKm, 45230.5);
      expect(v.status, 'active');
      expect(v.driverName, 'Abebe Kebede');
      expect(v.displayName, 'Toyota Hilux');
      expect(v.statusLabel, 'Active');
      expect(v.powertrainLabel, 'Diesel');
    });

    test('handles minimal JSON', () {
      final v = Vehicle.fromJson({'id': '2'});
      expect(v.id, '2');
      expect(v.plate, '');
      expect(v.status, 'active');
      expect(v.currentOdometerKm, 0);
    });
  });

  group('GpsDevice.fromJson', () {
    test('parses all fields', () {
      final d = GpsDevice.fromJson({
        'id': 'g1',
        'imei': '35612345******',
        'serial': 'SN123',
        'model': 'GT06N',
        'protocol': 'gt06',
        'firmware': '1.2.3',
        'sim_carrier': 'Ethio Telecom',
        'sim_number': '+251911234567',
        'vehicle_id': 'v1',
        'vehicle_plate': 'AA-12345',
        'status': 'authorized',
        'online': true,
        'last_message_at': '2026-12-13T10:30:00Z',
        'last_position': {'lat': 9.02, 'lon': 38.75},
        'reporting_interval_seconds': 30,
      });

      expect(d.id, 'g1');
      expect(d.imei, '35612345******');
      expect(d.protocol, 'gt06');
      expect(d.online, true);
      expect(d.status, 'authorized');
      expect(d.vehiclePlate, 'AA-12345');
      expect(d.lastPosition, isNotNull);
      expect(d.lastPosition!['lat'], 9.02);
      expect(d.reportingIntervalSeconds, 30);
      expect(d.statusLabel, 'Authorized');
    });
  });

  group('FleetAlert.fromJson', () {
    test('parses all fields', () {
      final a = FleetAlert.fromJson({
        'id': 'a1',
        'vehicle_id': 'v1',
        'vehicle_plate': 'AA-99999',
        'driver_id': 'd1',
        'alert_type': 'overspeed',
        'severity': 'critical',
        'message': 'Vehicle exceeded 120 km/h',
        'data': {'speed': 135},
        'acknowledged_at': null,
        'resolved_at': null,
        'created_at': '2026-12-13T09:00:00Z',
      });

      expect(a.id, 'a1');
      expect(a.alertType, 'overspeed');
      expect(a.severity, 'critical');
      expect(a.message, 'Vehicle exceeded 120 km/h');
      expect(a.isAcknowledged, false);
      expect(a.isResolved, false);
      expect(a.severityColor, 0xFFEF4444);
    });

    test('detects acknowledged and resolved state', () {
      final a = FleetAlert.fromJson({
        'id': 'a2',
        'alert_type': 'geofence_exit',
        'severity': 'medium',
        'message': 'Left zone A',
        'acknowledged_at': '2026-12-13T10:00:00Z',
        'resolved_at': '2026-12-13T11:00:00Z',
      });

      expect(a.isAcknowledged, true);
      expect(a.isResolved, true);
    });
  });

  group('RentalBooking.fromJson', () {
    test('parses all fields', () {
      final b = RentalBooking.fromJson({
        'id': 'r1',
        'vehicle_id': 'v1',
        'vehicle_plate': 'AA-11111',
        'customer_id': 'c1',
        'customer_name': 'Acme Corp',
        'start_date': '2026-12-15T00:00:00Z',
        'end_date': '2026-12-20T00:00:00Z',
        'status': 'confirmed',
        'deposit_amount': 5000.50,
      });

      expect(b.id, 'r1');
      expect(b.vehiclePlate, 'AA-11111');
      expect(b.customerName, 'Acme Corp');
      expect(b.status, 'confirmed');
      expect(b.statusLabel, 'Confirmed');
      expect(b.depositAmount, 5000.50);
    });
  });

  group('FleetDashboardStats.fromJson', () {
    test('parses all fields', () {
      final s = FleetDashboardStats.fromJson({
        'total_vehicles': 50,
        'moving': 15,
        'idle': 8,
        'parked': 20,
        'offline': 7,
        'active_alerts': 3,
        'maintenance_due': 5,
        'total_cost_month': 125000.75,
      });

      expect(s.totalVehicles, 50);
      expect(s.moving, 15);
      expect(s.idle, 8);
      expect(s.parked, 20);
      expect(s.offline, 7);
      expect(s.activeAlerts, 3);
      expect(s.maintenanceDue, 5);
      expect(s.totalCostMonth, 125000.75);
    });

    test('handles empty JSON', () {
      final s = FleetDashboardStats.fromJson({});
      expect(s.totalVehicles, 0);
      expect(s.moving, 0);
      expect(s.totalCostMonth, 0);
    });
  });

  group('IMEI validation', () {
    test('valid IMEI passes Luhn check', () {
      // 490154203237518 is a known valid IMEI
      expect(validateImeiLuhn('490154203237518'), true);
    });

    test('invalid IMEI fails Luhn check', () {
      expect(validateImeiLuhn('490154203237519'), false);
    });

    test('too short fails', () {
      expect(validateImeiLuhn('12345'), false);
    });

    test('too long fails', () {
      expect(validateImeiLuhn('1234567890123456'), false);
    });

    test('non-digit fails', () {
      expect(validateImeiLuhn('49015420323751A'), false);
    });

    test('extractImei strips IMEI: prefix', () {
      expect(extractImei('IMEI: 490154203237518'), '490154203237518');
    });

    test('extractImei finds 15-digit number in text', () {
      expect(extractImei('Device 490154203237518 found'), '490154203237518');
    });

    test('extractImei returns null for no match', () {
      expect(extractImei('no imei here'), isNull);
    });
  });

  group('VehicleState.fromJson', () {
    test('parses all fields', () {
      final vs = VehicleState.fromJson({
        'vehicle_id': 'v1',
        'lat': 9.02,
        'lon': 38.75,
        'speed': 65.5,
        'bearing': 180,
        'ignition': true,
        'fuel_level': 72.5,
        'battery_level': null,
        'status': 'moving',
        'last_position_at': '2026-12-13T12:00:00Z',
        'address': 'Bole, Addis Ababa',
        'driver_name': 'Abebe',
        'plate': 'AA-12345',
      });

      expect(vs.vehicleId, 'v1');
      expect(vs.lat, 9.02);
      expect(vs.lon, 38.75);
      expect(vs.speed, 65.5);
      expect(vs.ignition, true);
      expect(vs.fuelLevel, 72.5);
      expect(vs.batteryLevel, isNull);
      expect(vs.status, 'moving');
      expect(vs.address, 'Bole, Addis Ababa');
      expect(vs.plate, 'AA-12345');
    });
  });

  group('Trip', () {
    test('fromJson and durationFormatted', () {
      final t = Trip.fromJson({
        'id': 't1',
        'vehicle_id': 'v1',
        'start_time': '2026-12-13T08:00:00Z',
        'end_time': '2026-12-13T09:30:00Z',
        'start_address': 'Bole',
        'end_address': 'Megenagna',
        'distance_km': 12.5,
        'duration_seconds': 5400,
        'max_speed': 80,
        'avg_speed': 35,
      });

      expect(t.id, 't1');
      expect(t.distanceKm, 12.5);
      expect(t.durationSeconds, 5400);
      expect(t.durationFormatted, '1h 30m');
      expect(t.maxSpeed, 80);
      expect(t.avgSpeed, 35);
    });

    test('short duration formatted', () {
      final t = Trip.fromJson({
        'id': 't2',
        'duration_seconds': 300,
      });
      expect(t.durationFormatted, '5m');
    });
  });

  group('FleetDriver.fromJson', () {
    test('parses and detects licence expiry', () {
      final d = FleetDriver.fromJson({
        'id': 'd1',
        'name': 'Kebede',
        'licence_number': 'DL12345',
        'licence_classes': ['B', 'C1'],
        'licence_expiry': '2025-01-01T00:00:00Z',
        'safety_score': 85,
        'status': 'active',
      });

      expect(d.displayName, 'Kebede');
      expect(d.licenceClasses, ['B', 'C1']);
      expect(d.safetyScore, 85);
      expect(d.isLicenceExpired, true);
    });
  });

  group('MaintenancePlan', () {
    test('detects due state from overdue status', () {
      final p = MaintenancePlan.fromJson({
        'id': 'mp1',
        'name': 'Oil change',
        'trigger_days': 90,
        'last_service_date': DateTime.now().subtract(const Duration(days: 100)).toIso8601String(),
        'status': 'overdue',
      });

      expect(p.isDue, true);
      expect(p.statusLabel, 'Overdue');
    });

    test('detects due state from due_today status', () {
      final p = MaintenancePlan.fromJson({
        'id': 'mp1b',
        'name': 'Filter change',
        'trigger_days': 30,
        'status': 'due_today',
      });

      expect(p.isDue, true);
      expect(p.statusLabel, 'Due today');
    });

    test('not due when on_track status', () {
      final p = MaintenancePlan.fromJson({
        'id': 'mp2',
        'name': 'Tyre rotation',
        'trigger_days': 180,
        'last_service_date': DateTime.now().subtract(const Duration(days: 10)).toIso8601String(),
        'status': 'on_track',
      });

      expect(p.isDue, false);
      expect(p.statusLabel, 'On track');
    });

    test('never_serviced status', () {
      final p = MaintenancePlan.fromJson({
        'id': 'mp3',
        'name': 'Brake inspection',
        'status': 'never_serviced',
      });

      expect(p.isDue, false);
      expect(p.statusLabel, 'Never serviced');
    });
  });

  group('FuelLog.fromJson', () {
    test('parses all fields', () {
      final f = FuelLog.fromJson({
        'id': 'f1',
        'vehicle_id': 'v1',
        'litres': 45.5,
        'price_per_litre': 72.3,
        'total_cost': 3289.65,
        'station': 'NOC Bole',
        'odometer_km': 50000,
        'notes': 'Full tank',
        'logged_at': '2026-12-12T14:00:00Z',
      });

      expect(f.litres, 45.5);
      expect(f.pricePerLitre, 72.3);
      expect(f.totalCost, 3289.65);
      expect(f.station, 'NOC Bole');
    });
  });

  // ── Vehicle History Models ──────────────────────────────────────────────

  group('RoutePoint.fromJson', () {
    test('parses all fields', () {
      final p = RoutePoint.fromJson({
        't': '2026-12-15T08:30:00Z',
        'lat': 9.02,
        'lon': 38.75,
        'speed': 65.5,
        'bearing': 180.0,
        'ignition': true,
      });

      expect(p.t, '2026-12-15T08:30:00Z');
      expect(p.lat, 9.02);
      expect(p.lon, 38.75);
      expect(p.speed, 65.5);
      expect(p.bearing, 180.0);
      expect(p.ignition, true);
    });

    test('handles null bearing and ignition', () {
      final p = RoutePoint.fromJson({
        't': '2026-12-15T08:30:00Z',
        'lat': 9.0,
        'lon': 38.0,
        'speed': 0,
      });

      expect(p.bearing, isNull);
      expect(p.ignition, isNull);
    });

    test('null-safe with missing fields', () {
      final p = RoutePoint.fromJson({});
      expect(p.t, '');
      expect(p.lat, 0);
      expect(p.lon, 0);
      expect(p.speed, 0);
    });

    test('parses string numbers', () {
      final p = RoutePoint.fromJson({
        't': '2026-12-15T08:30:00Z',
        'lat': '9.02',
        'lon': '38.75',
        'speed': '65',
      });
      expect(p.lat, 9.02);
      expect(p.lon, 38.75);
      expect(p.speed, 65);
    });
  });

  group('HistoryStop.fromJson', () {
    test('parses all fields', () {
      final s = HistoryStop.fromJson({
        'start_time': '2026-12-15T09:00:00Z',
        'end_time': '2026-12-15T09:30:00Z',
        'duration_seconds': 1800,
        'lat': 9.02,
        'lon': 38.75,
        'kind': 'idle',
        'ongoing': false,
      });

      expect(s.startTime, '2026-12-15T09:00:00Z');
      expect(s.endTime, '2026-12-15T09:30:00Z');
      expect(s.durationSeconds, 1800);
      expect(s.lat, 9.02);
      expect(s.kind, 'idle');
      expect(s.ongoing, false);
    });

    test('handles minimal JSON', () {
      final s = HistoryStop.fromJson({});
      expect(s.startTime, '');
      expect(s.durationSeconds, 0);
      expect(s.kind, 'parking');
      expect(s.ongoing, false);
    });
  });

  group('StopSummary.fromJson', () {
    test('parses all fields', () {
      final s = StopSummary.fromJson({
        'parking_count': 5,
        'parking_seconds': 3600,
        'idle_count': 3,
        'idle_seconds': 1200,
        'longest_parking_seconds': 1800,
      });

      expect(s.parkingCount, 5);
      expect(s.parkingSeconds, 3600);
      expect(s.idleCount, 3);
      expect(s.idleSeconds, 1200);
      expect(s.longestParkingSeconds, 1800);
    });

    test('handles empty JSON', () {
      final s = StopSummary.fromJson({});
      expect(s.parkingCount, 0);
      expect(s.parkingSeconds, 0);
    });
  });

  group('RouteData.fromJson', () {
    test('parses full response', () {
      final r = RouteData.fromJson({
        'total_points': 5000,
        'returned_points': 2000,
        'thinned': true,
        'distance_km': 42.5,
        'max_speed': 120,
        'bounds': {'south': 9.0, 'west': 38.0, 'north': 9.1, 'east': 38.1},
        'points': [
          {'t': '2026-12-15T08:00:00Z', 'lat': 9.0, 'lon': 38.0, 'speed': 50},
          {'t': '2026-12-15T08:01:00Z', 'lat': 9.01, 'lon': 38.01, 'speed': 55},
        ],
        'stops': [
          {'start_time': '2026-12-15T09:00:00Z', 'end_time': '2026-12-15T09:30:00Z', 'duration_seconds': 1800, 'lat': 9.0, 'lon': 38.0, 'kind': 'parking', 'ongoing': false},
        ],
      });

      expect(r.totalPoints, 5000);
      expect(r.returnedPoints, 2000);
      expect(r.thinned, true);
      expect(r.distanceKm, 42.5);
      expect(r.bounds, isNotNull);
      expect(r.bounds!.south, 9.0);
      expect(r.points.length, 2);
      expect(r.stops.length, 1);
    });

    test('handles no bounds', () {
      final r = RouteData.fromJson({'bounds': null, 'total_points': 0});
      expect(r.bounds, isNull);
      expect(r.points, isEmpty);
    });
  });

  group('TimelineItem.fromJson', () {
    test('parses all fields', () {
      final t = TimelineItem.fromJson({
        'kind': 'trip',
        'at': '2026-12-15T08:00:00Z',
        'end': '2026-12-15T09:00:00Z',
        'title': 'Trip 15.2 km',
        'detail': '1 h, max 80 km/h',
        'lat': 9.02,
        'lon': 38.75,
        'ref_id': 'trip-1',
        'severity': null,
        'all_day': false,
      });

      expect(t.kind, 'trip');
      expect(t.at, '2026-12-15T08:00:00Z');
      expect(t.end, '2026-12-15T09:00:00Z');
      expect(t.title, 'Trip 15.2 km');
      expect(t.detail, '1 h, max 80 km/h');
      expect(t.lat, 9.02);
      expect(t.refId, 'trip-1');
      expect(t.severity, isNull);
      expect(t.allDay, false);
    });

    test('handles alert with severity', () {
      final t = TimelineItem.fromJson({
        'kind': 'alert',
        'at': '2026-12-15T10:00:00Z',
        'title': 'Overspeed',
        'severity': 'critical',
      });

      expect(t.kind, 'alert');
      expect(t.severity, 'critical');
    });

    test('handles all_day event', () {
      final t = TimelineItem.fromJson({
        'kind': 'service',
        'at': '2026-12-15T00:00:00Z',
        'title': 'Service',
        'all_day': true,
      });

      expect(t.allDay, true);
    });

    test('handles minimal JSON', () {
      final t = TimelineItem.fromJson({});
      expect(t.kind, '');
      expect(t.at, '');
      expect(t.title, '');
    });
  });

  group('DayRow.fromJson', () {
    test('parses all fields', () {
      final d = DayRow.fromJson({
        'day': '2026-12-15',
        'trips': 3,
        'distance_km': 45.5,
        'driving_seconds': 7200,
        'fuel_litres': 15.5,
        'fuel_cost': 1120.0,
        'charging_kwh': 0,
        'alerts': 1,
      });

      expect(d.day, '2026-12-15');
      expect(d.trips, 3);
      expect(d.distanceKm, 45.5);
      expect(d.drivingSeconds, 7200);
      expect(d.fuelLitres, 15.5);
    });

    test('handles empty JSON', () {
      final d = DayRow.fromJson({});
      expect(d.day, '');
      expect(d.trips, 0);
      expect(d.distanceKm, 0);
    });

    test('handles string numbers', () {
      final d = DayRow.fromJson({
        'day': '2026-12-15',
        'trips': '3',
        'distance_km': '45.5',
      });
      expect(d.trips, 3);
      expect(d.distanceKm, 45.5);
    });
  });

  group('VehicleHistorySummary.fromJson', () {
    test('parses full response', () {
      final s = VehicleHistorySummary.fromJson({
        'vehicle': {'id': 'v1', 'plate': 'AA-123', 'powertrain': 'diesel'},
        'distance_km': 150.5,
        'trip_distance_km': 148.0,
        'gps_distance_km': 150.5,
        'trips': {'count': 5, 'driving_seconds': 14400, 'idle_seconds': 1200, 'max_speed': 120, 'avg_speed': 55},
        'stops': {'parking_count': 3, 'parking_seconds': 7200, 'idle_count': 2, 'idle_seconds': 1200, 'longest_parking_seconds': 3600},
        'fuel': {'count': 2, 'litres': 50, 'cost': 3600, 'litres_per_100km': 33.22},
        'charging': {'count': 0, 'kwh': 0, 'cost': 0, 'seconds': 0, 'kwh_per_100km': null},
        'alerts': {'total': 3, 'critical': 1, 'high': 0, 'medium': 2, 'low': 0, 'info': 0, 'by_type': []},
        'geofence_events': [],
        'services': {'count': 1, 'cost': 5000},
        'costs': {'total': 8000, 'by_type': [{'cost_type': 'insurance', 'amount': 3000}]},
        'incidents': {'count': 0, 'cost': 0},
        'days': [
          {'day': '2026-12-15', 'trips': 2, 'distance_km': 50, 'driving_seconds': 3600, 'fuel_litres': 15, 'fuel_cost': 1080, 'charging_kwh': 0, 'alerts': 1},
        ],
      });

      expect(s.distanceKm, 150.5);
      expect(s.tripCount, 5);
      expect(s.drivingSeconds, 14400);
      expect(s.maxSpeed, 120);
      expect(s.stops.parkingCount, 3);
      expect(s.fuelCount, 2);
      expect(s.fuelLitres, 50);
      expect(s.litresPer100km, 33.22);
      expect(s.chargingCount, 0);
      expect(s.alerts.total, 3);
      expect(s.alerts.critical, 1);
      expect(s.serviceCount, 1);
      expect(s.costsTotal, 8000);
      expect(s.costsByType.length, 1);
      expect(s.days.length, 1);
      expect(s.powertrain, 'diesel');
      expect(s.hideFuel, false);
      expect(s.showCharging, false);
    });

    test('electric vehicle hides fuel and shows charging', () {
      final s = VehicleHistorySummary.fromJson({
        'vehicle': {'powertrain': 'electric'},
        'charging': {'count': 1, 'kwh': 30, 'cost': 100, 'seconds': 3600, 'kwh_per_100km': 15},
      });

      expect(s.hideFuel, true);
      expect(s.showCharging, true);
    });

    test('hybrid shows charging', () {
      final s = VehicleHistorySummary.fromJson({
        'vehicle': {'powertrain': 'hybrid'},
      });

      expect(s.hideFuel, false);
      expect(s.showCharging, true);
    });

    test('shows charging when count > 0 regardless of powertrain', () {
      final s = VehicleHistorySummary.fromJson({
        'vehicle': {'powertrain': 'diesel'},
        'charging': {'count': 1, 'kwh': 10, 'cost': 50, 'seconds': 1800},
      });

      expect(s.showCharging, true);
    });

    test('handles empty JSON', () {
      final s = VehicleHistorySummary.fromJson({});
      expect(s.distanceKm, 0);
      expect(s.tripCount, 0);
      expect(s.powertrain, isNull);
    });
  });

  group('FleetReportRow.fromJson', () {
    test('parses all fields', () {
      final r = FleetReportRow.fromJson({
        'vehicle_id': 'v1',
        'plate': 'AA-123',
        'make': 'Toyota',
        'model': 'Hilux',
        'powertrain': 'diesel',
        'group_id': 'g1',
        'trips': 10,
        'distance_km': 250.5,
        'driving_seconds': 28800,
        'idle_seconds': 3600,
        'max_speed': 130,
        'parking_count': 8,
        'parking_seconds': 14400,
        'fuel_litres': 80,
        'fuel_cost': 5760,
        'litres_per_100km': 31.94,
        'charging_kwh': 0,
        'charging_cost': 0,
        'alerts': 5,
        'serious_alerts': 2,
        'other_costs': 1000,
      });

      expect(r.vehicleId, 'v1');
      expect(r.plate, 'AA-123');
      expect(r.trips, 10);
      expect(r.distanceKm, 250.5);
      expect(r.litresPer100km, 31.94);
      expect(r.seriousAlerts, 2);
      expect(r.displayName, 'Toyota Hilux');
    });

    test('handles null litres_per_100km', () {
      final r = FleetReportRow.fromJson({
        'vehicle_id': 'v2',
        'litres_per_100km': null,
      });
      expect(r.litresPer100km, isNull);
    });

    test('handles string numbers', () {
      final r = FleetReportRow.fromJson({
        'vehicle_id': 'v3',
        'trips': '5',
        'distance_km': '100.5',
      });
      expect(r.trips, 5);
      expect(r.distanceKm, 100.5);
    });
  });

  group('FleetReportData.fromJson', () {
    test('parses full response', () {
      final d = FleetReportData.fromJson({
        'from': '2026-12-01T00:00:00Z',
        'to': '2026-12-16T00:00:00Z',
        'totals': {
          'vehicles': 10,
          'trips': 50,
          'distance_km': 2500,
          'driving_seconds': 180000,
          'idle_seconds': 36000,
          'parking_count': 80,
          'fuel_litres': 800,
          'fuel_cost': 57600,
          'charging_kwh': 100,
          'charging_cost': 2000,
          'alerts': 15,
          'other_costs': 10000,
        },
        'data': [
          {'vehicle_id': 'v1', 'plate': 'AA-123', 'trips': 5},
          {'vehicle_id': 'v2', 'plate': 'AA-456', 'trips': 10},
        ],
      });

      expect(d.from, '2026-12-01T00:00:00Z');
      expect(d.totals.vehicles, 10);
      expect(d.totals.trips, 50);
      expect(d.data.length, 2);
    });

    test('handles empty JSON', () {
      final d = FleetReportData.fromJson({});
      expect(d.from, '');
      expect(d.totals.vehicles, 0);
      expect(d.data, isEmpty);
    });
  });

  group('GeofenceEvent.fromJson', () {
    test('parses all fields', () {
      final e = GeofenceEvent.fromJson({
        'id': 'ge1',
        'occurred_at': '2026-12-15T10:30:00Z',
        'event_type': 'enter',
        'lat': 9.02,
        'lon': 38.75,
        'speed': 45.0,
        'geofence_id': 'gf1',
        'geofence_name': 'Office',
      });

      expect(e.id, 'ge1');
      expect(e.eventType, 'enter');
      expect(e.lat, 9.02);
      expect(e.geofenceName, 'Office');
    });

    test('handles minimal JSON', () {
      final e = GeofenceEvent.fromJson({'id': 'ge2'});
      expect(e.id, 'ge2');
      expect(e.eventType, '');
      expect(e.lat, 0);
      expect(e.geofenceName, isNull);
    });
  });
}
