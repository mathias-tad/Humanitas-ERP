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
}
