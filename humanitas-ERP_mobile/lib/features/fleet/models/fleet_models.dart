/// Fleet Management module models.
library;

double _d(dynamic v) =>
    v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) =>
    v == null || v.toString().isEmpty ? null : v.toString();
DateTime? _date(dynamic v) =>
    v == null ? null : DateTime.tryParse(v.toString())?.toLocal();
int _i(dynamic v) =>
    v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
List<String> _sl(dynamic v) {
  if (v is List) return v.map((e) => e.toString()).toList();
  if (v is String && v.isNotEmpty) return v.split(',').map((s) => s.trim()).toList();
  return const [];
}

// ── Vehicle ──────────────────────────────────────────────────────────────────

/// Backend status is 'active' | 'archived'.
const vehicleStatusLabels = <String, String>{
  'active': 'Active',
  'archived': 'Archived',
};

const powertrainLabels = <String, String>{
  'diesel': 'Diesel',
  'petrol': 'Petrol',
  'hybrid': 'Hybrid',
  'plugin_hybrid': 'Plug-in Hybrid',
  'electric': 'Electric',
  'cng_lpg': 'CNG / LPG',
};

class Vehicle {
  final String id;
  final String? typeId;
  final String? typeName;
  final String? typeIcon;
  final String? groupId;
  final String? groupName;
  final String plate;
  final String? vin;
  final String? engineNumber;
  final String? make;
  final String? model;
  final int? year;
  final String? color;
  final int? seats;
  final double? payloadKg;
  final String? powertrain;
  final double? tankCapacityLitres;
  final double? batteryCapacityKwh;
  final String? tyreSize;
  final String meterType;
  final double currentOdometerKm;
  final double currentEngineHours;
  final DateTime? purchaseDate;
  final double? purchasePrice;
  final String? department;
  final String status;
  final String? archiveReason;
  final String? driverName;
  final String? branchId;
  final String? companyId;

  const Vehicle({
    required this.id,
    this.typeId,
    this.typeName,
    this.typeIcon,
    this.groupId,
    this.groupName,
    this.plate = '',
    this.vin,
    this.engineNumber,
    this.make,
    this.model,
    this.year,
    this.color,
    this.seats,
    this.payloadKg,
    this.powertrain,
    this.tankCapacityLitres,
    this.batteryCapacityKwh,
    this.tyreSize,
    this.meterType = 'odometer',
    this.currentOdometerKm = 0,
    this.currentEngineHours = 0,
    this.purchaseDate,
    this.purchasePrice,
    this.department,
    this.status = 'active',
    this.archiveReason,
    this.driverName,
    this.branchId,
    this.companyId,
  });

  factory Vehicle.fromJson(Map<String, dynamic> j) => Vehicle(
        id: j['id'].toString(),
        typeId: _s(j['type_id']),
        typeName: _s(j['type_name']),
        typeIcon: _s(j['type_icon']),
        groupId: _s(j['group_id']),
        groupName: _s(j['group_name']),
        plate: j['plate']?.toString() ?? '',
        vin: _s(j['vin']),
        engineNumber: _s(j['engine_number']),
        make: _s(j['make']),
        model: _s(j['model']),
        year: j['year'] != null ? _i(j['year']) : null,
        color: _s(j['color']),
        seats: j['seats'] != null ? _i(j['seats']) : null,
        payloadKg: j['payload_kg'] != null ? _d(j['payload_kg']) : null,
        powertrain: _s(j['powertrain']),
        tankCapacityLitres:
            j['tank_capacity_litres'] != null ? _d(j['tank_capacity_litres']) : null,
        batteryCapacityKwh:
            j['battery_capacity_kwh'] != null ? _d(j['battery_capacity_kwh']) : null,
        tyreSize: _s(j['tyre_size']),
        meterType: j['meter_type']?.toString() ?? 'odometer',
        currentOdometerKm: _d(j['current_odometer_km']),
        currentEngineHours: _d(j['current_engine_hours']),
        purchaseDate: _date(j['purchase_date']),
        purchasePrice:
            j['purchase_price'] != null ? _d(j['purchase_price']) : null,
        department: _s(j['department']),
        status: j['status']?.toString() ?? 'active',
        archiveReason: _s(j['archive_reason']),
        driverName: _s(j['driver_name']),
        branchId: _s(j['branch_id']),
        companyId: _s(j['company_id']),
      );

  String get statusLabel => vehicleStatusLabels[status] ?? status;
  String get powertrainLabel => powertrainLabels[powertrain] ?? (powertrain ?? '');
  String get displayName =>
      [make, model].where((s) => s != null && s.isNotEmpty).join(' ');
}

// ── Vehicle page ─────────────────────────────────────────────────────────────

class VehiclePage {
  final List<Vehicle> items;
  final int page;
  final int total;

  const VehiclePage({this.items = const [], this.page = 1, this.total = 0});

  factory VehiclePage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return VehiclePage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(Vehicle.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  VehiclePage append(VehiclePage next) =>
      VehiclePage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Fleet Driver ─────────────────────────────────────────────────────────────

class FleetDriver {
  final String id;
  final String? contactId;
  final String? employeeId;
  /// Name from the joined contact or employee record.
  final String? contactName;
  final String? employeeName;
  final String? licenceNumber;
  final List<String> licenceClasses;
  final DateTime? licenceExpiry;
  final double safetyScore;
  final String status;
  final String? notes;

  const FleetDriver({
    required this.id,
    this.contactId,
    this.employeeId,
    this.contactName,
    this.employeeName,
    this.licenceNumber,
    this.licenceClasses = const [],
    this.licenceExpiry,
    this.safetyScore = 100,
    this.status = 'active',
    this.notes,
  });

  factory FleetDriver.fromJson(Map<String, dynamic> j) => FleetDriver(
        id: j['id'].toString(),
        contactId: _s(j['contact_id']),
        employeeId: _s(j['employee_id']),
        contactName: _s(j['contact_name']) ?? _s(j['display_name']) ?? _s(j['name']),
        employeeName: _s(j['employee_name']),
        licenceNumber: _s(j['licence_number']),
        licenceClasses: _sl(j['licence_classes']),
        licenceExpiry: _date(j['licence_expiry']),
        safetyScore: _d(j['safety_score']),
        status: j['status']?.toString() ?? 'active',
        notes: _s(j['notes']),
      );

  /// Best available display name from the joined contact or employee.
  String get displayName {
    if (contactName != null && contactName!.isNotEmpty) return contactName!;
    if (employeeName != null && employeeName!.isNotEmpty) return employeeName!;
    return licenceNumber ?? 'Driver';
  }

  bool get isLicenceExpired =>
      licenceExpiry != null && licenceExpiry!.isBefore(DateTime.now());
  bool get isLicenceExpiringSoon =>
      licenceExpiry != null &&
      !isLicenceExpired &&
      licenceExpiry!.isBefore(DateTime.now().add(const Duration(days: 30)));
}

class DriverPage {
  final List<FleetDriver> items;
  final int page;
  final int total;

  const DriverPage({this.items = const [], this.page = 1, this.total = 0});

  factory DriverPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return DriverPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(FleetDriver.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  DriverPage append(DriverPage next) =>
      DriverPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Unclaimed Device (from /fleet/devices/unclaimed) ────────────────────────

class UnclaimedDevice {
  final String imeiMasked;
  final String? protocol;
  final DateTime? firstSeen;
  final DateTime? lastSeen;
  final bool online;
  final int messages;

  const UnclaimedDevice({
    required this.imeiMasked,
    this.protocol,
    this.firstSeen,
    this.lastSeen,
    this.online = false,
    this.messages = 0,
  });

  factory UnclaimedDevice.fromJson(Map<String, dynamic> j) => UnclaimedDevice(
        imeiMasked: j['imei_masked']?.toString() ?? '',
        protocol: _s(j['protocol']),
        firstSeen: _date(j['first_seen']),
        lastSeen: _date(j['last_seen']),
        online: j['online'] == true,
        messages: _i(j['messages']),
      );
}

// ── GPS Device (managed, from /fleet/devices?stage=...) ─────────────────────

const gpsDeviceStatusLabels = <String, String>{
  'pending': 'Pending',
  'authorized': 'Authorized',
  'revoked': 'Revoked',
};

class GpsDevice {
  final String id;
  final String? imei;
  final String? serial;
  final String? model;
  final String? protocol;
  final String? firmware;
  final String? simCarrier;
  final String? simNumber;
  final String? vehicleId;
  final String? vehiclePlate;
  final String status;
  final bool online;
  final DateTime? lastMessageAt;
  final Map<String, dynamic>? lastPosition;
  final int reportingIntervalSeconds;

  const GpsDevice({
    required this.id,
    this.imei,
    this.serial,
    this.model,
    this.protocol,
    this.firmware,
    this.simCarrier,
    this.simNumber,
    this.vehicleId,
    this.vehiclePlate,
    this.status = 'pending',
    this.online = false,
    this.lastMessageAt,
    this.lastPosition,
    this.reportingIntervalSeconds = 60,
  });

  factory GpsDevice.fromJson(Map<String, dynamic> j) => GpsDevice(
        id: j['id'].toString(),
        imei: _s(j['imei']),
        serial: _s(j['serial']),
        model: _s(j['model']),
        protocol: _s(j['protocol']),
        firmware: _s(j['firmware']),
        simCarrier: _s(j['sim_carrier']),
        simNumber: _s(j['sim_number']),
        vehicleId: _s(j['vehicle_id']),
        vehiclePlate: _s(j['vehicle_plate']),
        status: j['status']?.toString() ?? 'pending',
        online: j['online'] == true,
        lastMessageAt: _date(j['last_message_at']),
        lastPosition: j['last_position'] is Map
            ? Map<String, dynamic>.from(j['last_position'] as Map)
            : null,
        reportingIntervalSeconds: _i(j['reporting_interval_seconds']),
      );

  String get statusLabel => gpsDeviceStatusLabels[status] ?? status;
}

class GpsDevicePage {
  final List<GpsDevice> items;
  final int page;
  final int total;

  const GpsDevicePage({this.items = const [], this.page = 1, this.total = 0});

  factory GpsDevicePage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return GpsDevicePage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(GpsDevice.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  GpsDevicePage append(GpsDevicePage next) =>
      GpsDevicePage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Fleet Alert ──────────────────────────────────────────────────────────────

const alertSeverityColors = <String, int>{
  'critical': 0xFFEF4444,
  'high': 0xFFF97316,
  'medium': 0xFFF59E0B,
  'low': 0xFF3B82F6,
  'info': 0xFF6B7280,
};

class FleetAlert {
  final String id;
  final String? vehicleId;
  final String? vehiclePlate;
  final String? driverId;
  final String alertType;
  final String severity;
  final String message;
  final Map<String, dynamic>? data;
  final DateTime? acknowledgedAt;
  final DateTime? resolvedAt;
  final DateTime? createdAt;

  const FleetAlert({
    required this.id,
    this.vehicleId,
    this.vehiclePlate,
    this.driverId,
    this.alertType = '',
    this.severity = 'medium',
    this.message = '',
    this.data,
    this.acknowledgedAt,
    this.resolvedAt,
    this.createdAt,
  });

  factory FleetAlert.fromJson(Map<String, dynamic> j) => FleetAlert(
        id: j['id'].toString(),
        vehicleId: _s(j['vehicle_id']),
        vehiclePlate: _s(j['vehicle_plate']),
        driverId: _s(j['driver_id']),
        alertType: j['alert_type']?.toString() ?? '',
        severity: j['severity']?.toString() ?? 'medium',
        message: j['message']?.toString() ?? '',
        data: j['data'] is Map
            ? Map<String, dynamic>.from(j['data'] as Map)
            : null,
        acknowledgedAt: _date(j['acknowledged_at']),
        resolvedAt: _date(j['resolved_at']),
        createdAt: _date(j['created_at']),
      );

  bool get isAcknowledged => acknowledgedAt != null;
  bool get isResolved => resolvedAt != null;
  int get severityColor => alertSeverityColors[severity] ?? 0xFF6B7280;
}

class AlertPage {
  final List<FleetAlert> items;
  final int page;
  final int total;

  const AlertPage({this.items = const [], this.page = 1, this.total = 0});

  factory AlertPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return AlertPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(FleetAlert.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  AlertPage append(AlertPage next) =>
      AlertPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Fuel Log ─────────────────────────────────────────────────────────────────

class FuelLog {
  final String id;
  final String? vehicleId;
  final String? driverId;
  final double litres;
  final double pricePerLitre;
  final double totalCost;
  final String? station;
  final double odometerKm;
  final double engineHours;
  final String? receiptUrl;
  final String? receiptFileName;
  final String? notes;
  final DateTime? loggedAt;

  const FuelLog({
    required this.id,
    this.vehicleId,
    this.driverId,
    this.litres = 0,
    this.pricePerLitre = 0,
    this.totalCost = 0,
    this.station,
    this.odometerKm = 0,
    this.engineHours = 0,
    this.receiptUrl,
    this.receiptFileName,
    this.notes,
    this.loggedAt,
  });

  factory FuelLog.fromJson(Map<String, dynamic> j) => FuelLog(
        id: j['id'].toString(),
        vehicleId: _s(j['vehicle_id']),
        driverId: _s(j['driver_id']),
        litres: _d(j['litres']),
        pricePerLitre: _d(j['price_per_litre']),
        totalCost: _d(j['total_cost']),
        station: _s(j['station']),
        odometerKm: _d(j['odometer_km']),
        engineHours: _d(j['engine_hours']),
        receiptUrl: _s(j['receipt_url']),
        receiptFileName: _s(j['receipt_file_name']),
        notes: _s(j['notes']),
        loggedAt: _date(j['logged_at']),
      );
}

class FuelLogPage {
  final List<FuelLog> items;
  final int page;
  final int total;

  const FuelLogPage({this.items = const [], this.page = 1, this.total = 0});

  factory FuelLogPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return FuelLogPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(FuelLog.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  FuelLogPage append(FuelLogPage next) =>
      FuelLogPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Maintenance Plan ─────────────────────────────────────────────────────────

/// Backend status: 'overdue'|'due_today'|'due_soon'|'on_track'|'never_serviced'.
const maintenanceStatusLabels = <String, String>{
  'overdue': 'Overdue',
  'due_today': 'Due today',
  'due_soon': 'Due soon',
  'on_track': 'On track',
  'never_serviced': 'Never serviced',
};

class MaintenancePlan {
  final String id;
  final String? vehicleId;
  final String name;
  final int? triggerDays;
  final double? triggerKm;
  final double? triggerHours;
  final String status;
  final DateTime? lastServiceDate;
  final double? lastServiceKm;
  final double? lastServiceHours;

  const MaintenancePlan({
    required this.id,
    this.vehicleId,
    this.name = '',
    this.triggerDays,
    this.triggerKm,
    this.triggerHours,
    this.status = 'on_track',
    this.lastServiceDate,
    this.lastServiceKm,
    this.lastServiceHours,
  });

  factory MaintenancePlan.fromJson(Map<String, dynamic> j) => MaintenancePlan(
        id: j['id'].toString(),
        vehicleId: _s(j['vehicle_id']),
        name: j['name']?.toString() ?? '',
        triggerDays: j['trigger_days'] != null ? _i(j['trigger_days']) : null,
        triggerKm: j['trigger_km'] != null ? _d(j['trigger_km']) : null,
        triggerHours:
            j['trigger_hours'] != null ? _d(j['trigger_hours']) : null,
        status: j['status']?.toString() ?? 'on_track',
        lastServiceDate: _date(j['last_service_date']),
        lastServiceKm:
            j['last_service_km'] != null ? _d(j['last_service_km']) : null,
        lastServiceHours:
            j['last_service_hours'] != null ? _d(j['last_service_hours']) : null,
      );

  String get statusLabel => maintenanceStatusLabels[status] ?? status;
  bool get isDue => status == 'overdue' || status == 'due_today';
}

class MaintenancePlanPage {
  final List<MaintenancePlan> items;
  final int page;
  final int total;

  const MaintenancePlanPage({this.items = const [], this.page = 1, this.total = 0});

  factory MaintenancePlanPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return MaintenancePlanPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(MaintenancePlan.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  MaintenancePlanPage append(MaintenancePlanPage next) =>
      MaintenancePlanPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Trip ─────────────────────────────────────────────────────────────────────

class Trip {
  final String id;
  final String? vehicleId;
  final String? driverId;
  final DateTime? startTime;
  final DateTime? endTime;
  final String? startAddress;
  final String? endAddress;
  final double distanceKm;
  final int durationSeconds;
  final double maxSpeed;
  final double avgSpeed;
  final int idleSeconds;
  final int stops;
  final dynamic route;

  const Trip({
    required this.id,
    this.vehicleId,
    this.driverId,
    this.startTime,
    this.endTime,
    this.startAddress,
    this.endAddress,
    this.distanceKm = 0,
    this.durationSeconds = 0,
    this.maxSpeed = 0,
    this.avgSpeed = 0,
    this.idleSeconds = 0,
    this.stops = 0,
    this.route,
  });

  factory Trip.fromJson(Map<String, dynamic> j) => Trip(
        id: j['id'].toString(),
        vehicleId: _s(j['vehicle_id']),
        driverId: _s(j['driver_id']),
        startTime: _date(j['start_time']),
        endTime: _date(j['end_time']),
        startAddress: _s(j['start_address']),
        endAddress: _s(j['end_address']),
        distanceKm: _d(j['distance_km']),
        durationSeconds: _i(j['duration_seconds']),
        maxSpeed: _d(j['max_speed']),
        avgSpeed: _d(j['avg_speed']),
        idleSeconds: _i(j['idle_seconds']),
        stops: _i(j['stops']),
        route: j['route'],
      );

  String get durationFormatted {
    final h = durationSeconds ~/ 3600;
    final m = (durationSeconds % 3600) ~/ 60;
    if (h > 0) return '${h}h ${m}m';
    return '${m}m';
  }
}

class TripPage {
  final List<Trip> items;
  final int page;
  final int total;

  const TripPage({this.items = const [], this.page = 1, this.total = 0});

  factory TripPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return TripPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(Trip.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  TripPage append(TripPage next) =>
      TripPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Rental Booking ───────────────────────────────────────────────────────────

const rentalStatusLabels = <String, String>{
  'draft': 'Draft',
  'confirmed': 'Confirmed',
  'checked_out': 'Checked out',
  'checked_in': 'Checked in',
  'completed': 'Completed',
  'cancelled': 'Cancelled',
};

class RentalBooking {
  final String id;
  final String? vehicleId;
  final String? vehiclePlate;
  final String? classId;
  final String? customerId;
  final String? customerName;
  final DateTime? startDate;
  final DateTime? endDate;
  final DateTime? actualStart;
  final DateTime? actualEnd;
  final String status;
  final int bufferHours;
  final String? notes;
  final double depositAmount;

  const RentalBooking({
    required this.id,
    this.vehicleId,
    this.vehiclePlate,
    this.classId,
    this.customerId,
    this.customerName,
    this.startDate,
    this.endDate,
    this.actualStart,
    this.actualEnd,
    this.status = 'draft',
    this.bufferHours = 0,
    this.notes,
    this.depositAmount = 0,
  });

  factory RentalBooking.fromJson(Map<String, dynamic> j) => RentalBooking(
        id: j['id'].toString(),
        vehicleId: _s(j['vehicle_id']),
        vehiclePlate: _s(j['vehicle_plate']),
        classId: _s(j['class_id']),
        customerId: _s(j['customer_id']),
        customerName: _s(j['customer_name']),
        startDate: _date(j['start_date']),
        endDate: _date(j['end_date']),
        actualStart: _date(j['actual_start']),
        actualEnd: _date(j['actual_end']),
        status: j['status']?.toString() ?? 'draft',
        bufferHours: _i(j['buffer_hours']),
        notes: _s(j['notes']),
        depositAmount: _d(j['deposit_amount']),
      );

  String get statusLabel => rentalStatusLabels[status] ?? status;
}

class RentalBookingPage {
  final List<RentalBooking> items;
  final int page;
  final int total;

  const RentalBookingPage({this.items = const [], this.page = 1, this.total = 0});

  factory RentalBookingPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return RentalBookingPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(RentalBooking.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  RentalBookingPage append(RentalBookingPage next) => RentalBookingPage(
      items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Dashboard Stats ──────────────────────────────────────────────────────────

class FleetDashboardStats {
  final int totalVehicles;
  final int moving;
  final int idle;
  final int parked;
  final int offline;
  final int activeAlerts;
  final int maintenanceDue;
  final double totalCostMonth;

  const FleetDashboardStats({
    this.totalVehicles = 0,
    this.moving = 0,
    this.idle = 0,
    this.parked = 0,
    this.offline = 0,
    this.activeAlerts = 0,
    this.maintenanceDue = 0,
    this.totalCostMonth = 0,
  });

  factory FleetDashboardStats.fromJson(Map<String, dynamic> j) =>
      FleetDashboardStats(
        totalVehicles: _i(j['total_vehicles']),
        moving: _i(j['moving']),
        idle: _i(j['idle']),
        parked: _i(j['parked']),
        offline: _i(j['offline']),
        activeAlerts: _i(j['active_alerts']),
        maintenanceDue: _i(j['maintenance_due']),
        totalCostMonth: _d(j['total_cost_month']),
      );
}

// ── Vehicle State (live telemetry from /fleet/live-map) ─────────────────────

class VehicleState {
  final String vehicleId;
  final String? plate;
  final String? make;
  final String? model;
  final String? vehicleType;
  final String? powertrain;
  final double lat;
  final double lon;
  final double speed;
  final double bearing;
  final bool ignition;
  final double? fuelLevel;
  final double? batteryLevel;
  final String status;
  final DateTime? lastPositionAt;
  final String? address;
  final String? driverName;
  final String? currentTripId;
  final String? branchId;
  final String? groupName;

  const VehicleState({
    required this.vehicleId,
    this.plate,
    this.make,
    this.model,
    this.vehicleType,
    this.powertrain,
    this.lat = 0,
    this.lon = 0,
    this.speed = 0,
    this.bearing = 0,
    this.ignition = false,
    this.fuelLevel,
    this.batteryLevel,
    this.status = 'offline',
    this.lastPositionAt,
    this.address,
    this.driverName,
    this.currentTripId,
    this.branchId,
    this.groupName,
  });

  factory VehicleState.fromJson(Map<String, dynamic> j) => VehicleState(
        vehicleId: j['vehicle_id']?.toString() ?? j['id']?.toString() ?? '',
        plate: _s(j['plate']),
        make: _s(j['make']),
        model: _s(j['model']),
        vehicleType: _s(j['vehicle_type']),
        powertrain: _s(j['powertrain']),
        lat: _d(j['lat']),
        // Backend live-map returns 'lng'; fall back to 'lon'.
        lon: _d(j['lng'] ?? j['lon']),
        speed: _d(j['speed']),
        // Backend live-map returns 'heading'; fall back to 'bearing'.
        bearing: _d(j['heading'] ?? j['bearing']),
        ignition: j['ignition'] == true,
        fuelLevel: j['fuel_level'] != null ? _d(j['fuel_level']) : null,
        // Backend returns 'battery_pct'; model stores as batteryLevel.
        batteryLevel: j['battery_pct'] != null
            ? _d(j['battery_pct'])
            : (j['battery_level'] != null ? _d(j['battery_level']) : null),
        // Backend returns 'motion_status'; fall back to 'status'.
        status: (j['motion_status'] ?? j['status'])?.toString() ?? 'offline',
        lastPositionAt: _date(j['last_contact'] ?? j['last_position_at']),
        address: _s(j['address']),
        driverName: _s(j['driver_name']),
        currentTripId: _s(j['current_trip_id']),
        branchId: _s(j['branch_id']),
        groupName: _s(j['group_name']),
      );
}

// ── IMEI / device-id validation ─────────────────────────────────────────────

/// Validates an IMEI number using the Luhn checksum algorithm.
/// An IMEI is 15 decimal digits; the last digit is the check digit.
bool validateImeiLuhn(String imei) {
  if (imei.length != 15 || !RegExp(r'^\d{15}$').hasMatch(imei)) return false;
  var sum = 0;
  for (var i = 0; i < 15; i++) {
    var d = int.parse(imei[i]);
    if (i.isOdd) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 == 0;
}

/// Returns true for a 15-digit IMEI (Luhn-valid) or a PHONE-{userId} device id.
bool isValidDeviceId(String id) {
  if (id.startsWith('PHONE-') && id.length > 6) return true;
  return validateImeiLuhn(id);
}

/// Extracts a 15-digit IMEI from scanned text, stripping "IMEI:" prefix
/// and other non-digit characters.
String? extractImei(String raw) {
  // Strip common prefixes
  var cleaned = raw.replaceAll(RegExp(r'^IMEI:\s*', caseSensitive: false), '');
  // Find first 15-digit number
  final match = RegExp(r'\d{15}').firstMatch(cleaned);
  return match?.group(0);
}
