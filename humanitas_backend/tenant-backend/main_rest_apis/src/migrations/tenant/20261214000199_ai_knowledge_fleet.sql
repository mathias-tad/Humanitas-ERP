-- ==============================================================================
-- AI knowledge for Fleet Management (rule 20): vehicles, drivers, GPS tracking,
-- fuel logs, EV charging, maintenance, costs, rental, dashboard. Web and mobile. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'fleet', 'Fleet Vehicles', '/fleet/vehicles', 'FleetVehiclesScreen', 'Home -> Fleet -> Vehicles', 'both',
  'Manage the fleet of vehicles, construction equipment and agricultural machinery. Each vehicle has a type, group, plate, VIN, engine number, make/model/year, powertrain, meters (odometer and/or engine hours), purchase info, and a currently assigned driver. Vehicles can be archived with a reason. The vehicle detail page shows tabs for documents, fuel logs, maintenance plans, service logs, costs, meter readings, assignments, alerts and incidents.',
  $kb$["create_vehicle", "edit_vehicle", "archive_vehicle", "restore_vehicle", "assign_driver", "add_fuel_log", "add_meter_reading", "add_document", "export_vehicles"]$kb$::jsonb,
  $kb$[{"label": "New Vehicle", "location": "Fleet -> Vehicles list"}, {"label": "Edit / Archive / Restore", "location": "Vehicle detail page"}, {"label": "Assign Driver", "location": "Vehicle detail -> Assignment tab"}, {"label": "Export", "location": "Vehicles list toolbar"}]$kb$::jsonb,
  $kb$["view_vehicles", "create_vehicles", "edit_vehicles", "delete_vehicles", "archive_vehicles", "export_vehicles"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Vehicles and click New Vehicle.", "Fill in the vehicle wizard: type, plate, VIN, make/model/year, powertrain, meters.", "Save and open the vehicle to see its tabs: Documents, Fuel, Maintenance, Costs, Readings, Assignments, Alerts, Incidents.", "To archive, click Archive on the vehicle detail page; restore from the Archived filter."], "mobile": ["Open Home -> Fleet -> Vehicles and tap the + button.", "Fill in vehicle details and save.", "Tap a vehicle to see its detail tabs.", "Long-press for archive/restore option."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Drivers', '/fleet/drivers', 'FleetDriversScreen', 'Home -> Fleet -> Drivers', 'both',
  'Register drivers with their Ethiopian licence classes (A1-A3 motorcycle, B light vehicle, C1-C3 heavy goods, D1-D3 passenger, P professional), licence expiry, safety score, and optionally link to a contact or employee. Driver status can be active, suspended or inactive. Each driver shows their assignment history, documents and safety score calculated from incidents.',
  $kb$["create_driver", "edit_driver", "delete_driver", "view_assignment_history", "view_safety_score"]$kb$::jsonb,
  $kb$[{"label": "New Driver", "location": "Fleet -> Drivers list"}, {"label": "Edit / Suspend", "location": "Driver detail page"}]$kb$::jsonb,
  $kb$["view_drivers", "create_drivers", "edit_drivers", "delete_drivers"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Drivers and click New Driver.", "Enter licence number, select Ethiopian licence classes, set the expiry date.", "Optionally link the driver to a contact or employee record.", "Save to see the driver detail with assignment history and safety score."], "mobile": ["Open Home -> Fleet -> Drivers and tap +.", "Fill in driver details with licence classes and save.", "Open a driver to see their safety score and assigned vehicles."]}$kb$::jsonb
),
(
  'fleet', 'GPS Tracking and Live Map', '/fleet/map', 'FleetMapScreen', 'Home -> Fleet -> Map', 'both',
  'View all vehicles on a live map with real-time GPS positions, speed, ignition status, and driver name. Filter by group, status (moving/idle/parked/offline), or search by plate. Click a vehicle to see its trail, trips, and geofence events. Manage GPS devices (register by IMEI, authorize, revoke) and geofences (circle or polygon zones with speed limits and time windows). View trips with start/end points, distance, duration, max/average speed and idle time.',
  $kb$["view_live_map", "register_gps_device", "authorize_gps_device", "revoke_gps_device", "create_geofence", "edit_geofence", "delete_geofence", "view_trips", "export_trips"]$kb$::jsonb,
  $kb$[{"label": "Live Map", "location": "Fleet -> Map"}, {"label": "GPS Devices", "location": "Fleet -> GPS Devices"}, {"label": "New device", "location": "Fleet -> GPS Devices, top bar"}, {"label": "Authorize / Revoke", "location": "GPS device detail"}, {"label": "Geofences", "location": "Fleet -> Geofences"}, {"label": "Trips", "location": "Fleet -> Trips or Vehicle detail"}]$kb$::jsonb,
  $kb$["view_live_map", "view_gps_devices", "create_gps_devices", "authorize_gps_devices", "delete_gps_devices", "view_geofences", "create_geofences", "edit_geofences", "delete_geofences", "view_trips", "export_trips"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Map to see all vehicles on the live map.", "Click a vehicle marker for speed, driver, last update.", "Open Fleet -> GPS Devices to register new devices by IMEI and authorize them.", "Open Fleet -> Geofences to create circle or polygon zones with speed limits.", "Open Fleet -> Trips to see trip history with distance, duration, and route."], "mobile": ["Open Home -> Fleet -> Map to see the live map.", "Tap a vehicle pin for details.", "Manage GPS Devices and Geofences from the Fleet menu.", "View trips in Fleet -> Trips with route details."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Fuel and Energy', '/fleet/fuel-logs', 'FleetFuelScreen', 'Home -> Fleet -> Fuel', 'both',
  'Track fuel consumption and EV charging sessions. Log fuel fill-ups with litres, price per litre, total cost, fuel station name and odometer reading; a cost entry of type fuel is created automatically. Log EV charging sessions with start/end state of charge (SOC), kWh consumed, cost and charging location. Filter by vehicle and date range.',
  $kb$["create_fuel_log", "edit_fuel_log", "delete_fuel_log", "create_ev_charging", "edit_ev_charging"]$kb$::jsonb,
  $kb$[{"label": "New fuel log", "location": "Fleet -> Fuel Logs, top bar"}, {"label": "New charging session", "location": "Fleet -> EV Charging, top bar"}, {"label": "Edit / Delete", "location": "A fuel log or charging session detail"}]$kb$::jsonb,
  $kb$["view_fuel_logs", "create_fuel_logs", "edit_fuel_logs", "delete_fuel_logs", "view_ev_charging", "create_ev_charging", "edit_ev_charging"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Fuel Logs and click New fuel log.", "Pick the vehicle, enter litres, price per litre and station; the total cost is calculated.", "Enter the odometer reading to keep the vehicle meter up to date.", "For electric vehicles, open Fleet -> EV Charging and log the session with kWh and SOC."], "mobile": ["Open Home -> Fleet -> Fuel tab.", "Tap + to log a fuel fill-up or charging session.", "The cost is automatically recorded in Fleet -> Costs."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Maintenance and Service', '/fleet/maintenance', 'FleetMaintenanceScreen', 'Home -> Fleet -> Maintenance', 'both',
  'Create maintenance plans per vehicle with triggers based on days since last service, kilometres driven, or engine hours run. Plans show status: overdue, due today, due soon (within 10%% of the trigger), on track, or never serviced. Log service visits with date, odometer, engine hours, cost, workshop and technician; logging a service resets the plan counters and recalculates its status.',
  $kb$["create_maintenance_plan", "edit_maintenance_plan", "log_service", "view_service_history"]$kb$::jsonb,
  $kb$[{"label": "New Plan", "location": "Fleet -> Maintenance"}, {"label": "Log Service", "location": "Fleet -> Service Logs or Maintenance plan detail"}]$kb$::jsonb,
  $kb$["view_maintenance", "create_maintenance", "edit_maintenance"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Maintenance and click New Plan for a vehicle.", "Set trigger intervals: every N days, every N km, or every N engine hours.", "When service is done, open Fleet -> Service Logs and click New service log.", "Pick the vehicle and optionally link the plan; enter date, odometer, cost and workshop.", "The plan status updates automatically."], "mobile": ["Open Home -> Fleet -> Maintenance.", "Tap + to create a plan with day/km/hour triggers.", "Tap Log Service when a service is completed.", "Plan cards show status badges: overdue (red), due soon (orange), on track (green)."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Costs and Reports', '/fleet/costs', 'FleetCostsScreen', 'Home -> Fleet -> Costs', 'both',
  'Track all vehicle costs by type: fuel, maintenance, insurance, fines, tolls, parking and other. Each cost entry records the vehicle, amount, date and description. Fuel logs and service logs create cost entries automatically. View cost summaries grouped by vehicle, cost type or time period. Export fleet reports as CSV.',
  $kb$["create_cost", "edit_cost", "delete_cost", "view_fleet_reports", "export_fleet_reports"]$kb$::jsonb,
  $kb$[{"label": "New cost", "location": "Fleet -> Costs, top bar"}, {"label": "Reports", "location": "Fleet -> Reports"}, {"label": "Export", "location": "Fleet -> Reports, top bar"}]$kb$::jsonb,
  $kb$["view_fleet_costs", "create_fleet_costs", "edit_fleet_costs", "delete_fleet_costs", "view_fleet_reports", "export_fleet_reports"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Costs and click New cost.", "Pick the vehicle, choose the cost type, enter the amount and date.", "Open Fleet -> Reports for cost summaries by vehicle, type and period.", "Click Export to download the report as CSV."], "mobile": ["Open Home -> Fleet -> Costs.", "Tap + to record a new cost.", "Use filter chips to view by type or vehicle.", "Open Reports for summaries."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Alerts and Incidents', '/fleet/alerts', 'FleetAlertsScreen', 'Home -> Fleet -> Alerts', 'both',
  'View fleet alerts by severity (critical, high, medium, low, info): document and licence expiry, maintenance overdue, geofence violations, speeding. Acknowledge and resolve alerts. Record fleet incidents (accidents, fines, violations, complaints) with cost and status tracking. Incidents affect the driver safety score.',
  $kb$["acknowledge_alert", "resolve_alert", "create_incident", "edit_incident"]$kb$::jsonb,
  $kb$[{"label": "Acknowledge", "location": "An alert row"}, {"label": "Resolve", "location": "An alert detail"}, {"label": "New Incident", "location": "Fleet -> Incidents"}, {"label": "Edit", "location": "An incident detail"}]$kb$::jsonb,
  $kb$["view_fleet_alerts", "acknowledge_fleet_alerts", "resolve_fleet_alerts"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Alerts to see all alerts sorted by severity.", "Click Acknowledge on an alert you have seen.", "Click Resolve when the issue is fixed.", "Open Fleet -> Incidents to record accidents, fines or violations."], "mobile": ["Open Home -> Fleet -> Alerts.", "Tap an alert to acknowledge or resolve it.", "Open Incidents to log fleet incidents."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Rental', '/fleet/rental', 'FleetRentalScreen', 'Home -> Fleet -> Rental', 'both',
  'Manage vehicle and equipment rental: define rental classes with rate cards (hourly, half-day, daily, weekly, monthly, per-km, with/without operator, mobilization/demobilization fees), create bookings for customers with availability checking, generate contracts with deposit tracking, perform check-out and check-in inspections with photos and accessories, add return charges (extra km, extra hours, late return, fuel, damage, cleaning, fines), and track operator timesheets approved by customers.',
  $kb$["create_booking", "confirm_booking", "check_out", "check_in", "complete_booking", "cancel_booking", "create_contract", "create_inspection", "create_charge", "create_timesheet", "approve_timesheet"]$kb$::jsonb,
  $kb$[{"label": "New Booking", "location": "Fleet -> Rental -> Bookings"}, {"label": "Confirm / Check Out / Check In / Complete / Cancel", "location": "Booking detail, top bar"}, {"label": "Contract", "location": "Booking detail -> Contract tab"}, {"label": "Inspection", "location": "Booking detail -> Inspections tab"}, {"label": "Charges", "location": "Booking detail -> Charges tab"}, {"label": "Timesheets", "location": "Fleet -> Rental -> Timesheets"}]$kb$::jsonb,
  $kb$["view_rentals", "create_rentals", "edit_rentals", "delete_rentals", "view_rental_contracts", "create_rental_contracts", "view_rental_inspections", "create_rental_inspections", "view_rental_timesheets", "create_rental_timesheets", "approve_rental_timesheets"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Rental -> Bookings and click New Booking.", "Pick the customer, choose a vehicle or rental class, set start and end dates.", "Confirm the booking; availability is checked to prevent overbooking.", "On the rental day, click Check Out and complete the check-out inspection with photos.", "When the vehicle returns, click Check In and complete the return inspection.", "Add charges for extra km, late return or damage in the Charges tab.", "Click Complete to finalise the booking.", "For equipment with operators, log timesheets in Fleet -> Rental -> Timesheets."], "mobile": ["Open Home -> Fleet -> Rental.", "Tap + to create a booking for a customer.", "Use the status buttons to move the booking through its lifecycle.", "Tap Inspection to record check-out and check-in with photos.", "Add charges and timesheets from the booking detail."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Dashboard', '/fleet/dashboard', 'FleetDashboardScreen', 'Home -> Fleet', 'both',
  'Fleet overview dashboard with key performance indicators: total, active and archived vehicle counts; real-time vehicle status from GPS (moving, idle, parked, offline); alert counts by severity (critical, high, medium, low) with unresolved total; fuel consumption and cost this month; maintenance plans that are overdue, due today or due soon; cost breakdown by type for the current month; active, upcoming and completed rental bookings.',
  $kb$["view_fleet_dashboard"]$kb$::jsonb,
  $kb$[{"label": "Dashboard", "location": "Fleet -> Dashboard (default landing page)"}]$kb$::jsonb,
  $kb$["view_fleet_dashboard", "view_vehicles", "view_fleet_alerts", "view_fuel_logs", "view_maintenance", "view_fleet_costs", "view_rentals", "view_live_map"]$kb$::jsonb,
  $kb${"web": ["Open Fleet to land on the dashboard.", "KPI cards show vehicle counts, GPS status, alerts, fuel costs and maintenance due.", "Click any card to drill down to the relevant list page."], "mobile": ["Open Home -> Fleet to see the dashboard.", "Scroll through KPI cards for vehicles, GPS status, alerts and costs.", "Tap a card to navigate to the detail page."]}$kb$::jsonb
),
(
  'fleet', 'Fleet Settings', '/fleet/settings', NULL, NULL, 'web',
  'Configure fleet module settings per company: default maintenance intervals, fuel price defaults, alert thresholds, rental terms templates, and GPS reporting intervals.',
  $kb$["edit_fleet_settings"]$kb$::jsonb,
  $kb$[{"label": "Settings", "location": "Fleet -> Settings"}]$kb$::jsonb,
  $kb$["view_fleet_settings", "edit_fleet_settings"]$kb$::jsonb,
  $kb${"web": ["Open Fleet -> Settings to configure defaults and thresholds."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
