import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList, type PagedResponse } from '@/components/platform/InfiniteList';
import { useEffect, useRef, useCallback, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '@/config/api.config';

// ── Powertrain ────────────────────────────────────────────────────────────
export type Powertrain = 'petrol' | 'diesel' | 'electric' | 'hybrid' | 'plugin_hybrid' | 'cng_lpg';

export const POWERTRAIN_TYPES: Powertrain[] = ['petrol', 'diesel', 'electric', 'hybrid', 'plugin_hybrid', 'cng_lpg'];
export const POWERTRAIN_LABELS: Record<Powertrain, string> = {
  petrol: 'Petrol', diesel: 'Diesel', electric: 'Electric', hybrid: 'Hybrid',
  plugin_hybrid: 'Plug-in Hybrid', cng_lpg: 'CNG / LPG',
};

// ── Vehicle Status ────────────────────────────────────────────────────────
export type VehicleStatus = 'active' | 'archived';

export const VEHICLE_STATUSES: VehicleStatus[] = ['active', 'archived'];
export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  active: 'Active', archived: 'Archived',
};

// ── Motion Status (live map / positions only) ─────────────────────────────
export type MotionStatus = 'moving' | 'idle' | 'parked' | 'offline';

export const MOTION_STATUS_LABELS: Record<MotionStatus, string> = {
  moving: 'Moving', idle: 'Idle', parked: 'Parked', offline: 'Offline',
};
export const MOTION_STATUS_COLORS: Record<MotionStatus, string> = {
  moving: 'bg-success', idle: 'bg-warning', parked: 'bg-primary', offline: 'bg-muted-foreground',
};

// ── Vehicle Types (from vehicle-types table) ──────────────────────────────
export type VehicleCategory = 'vehicle' | 'construction' | 'agriculture' | 'other';

export interface VehicleTypeRecord {
  id: string;
  name: string;
  icon: string | null;
  category: VehicleCategory | null;
}

// ── Groups ────────────────────────────────────────────────────────────────
export interface FleetGroup {
  id: string;
  name: string;
  description: string | null;
  company_id: string | null;
  branch_id: string | null;
}

// ── Meter Types ───────────────────────────────────────────────────────────
export type MeterType = 'odometer' | 'engine_hours' | 'both';

// ── Vehicle ───────────────────────────────────────────────────────────────
export interface Vehicle {
  id: string;
  type_id: string | null;
  type_name: string | null;
  group_id: string | null;
  group_name: string | null;
  plate: string;
  vin: string | null;
  engine_number: string | null;
  make: string;
  model: string;
  year: number | null;
  color: string | null;
  seats: number | null;
  payload_kg: number | null;
  powertrain: Powertrain;
  tank_capacity_litres: number | null;
  battery_capacity_kwh: number | null;
  tyre_size: string | null;
  meter_type: MeterType | null;
  current_odometer_km: number;
  current_engine_hours: number;
  purchase_date: string | null;
  purchase_price: number | null;
  driver_id: string | null;
  driver_name: string | null;
  department: string | null;
  status: VehicleStatus;
  branch_id: string | null;
  branch_name: string | null;
  company_id: string | null;
  archive_reason: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleInput {
  type_id?: string | null;
  group_id?: string | null;
  plate?: string;
  vin?: string | null;
  engine_number?: string | null;
  make?: string;
  model?: string;
  year?: number | null;
  color?: string | null;
  seats?: number | null;
  payload_kg?: number | null;
  powertrain?: Powertrain;
  tank_capacity_litres?: number | null;
  battery_capacity_kwh?: number | null;
  tyre_size?: string | null;
  meter_type?: MeterType | null;
  current_odometer_km?: number | null;
  current_engine_hours?: number | null;
  purchase_date?: string | null;
  purchase_price?: number | null;
  driver_id?: string | null;
  department?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface VehicleFilters {
  search?: string;
  status?: VehicleStatus;
  type_id?: string;
  group_id?: string;
  powertrain?: Powertrain;
  page?: number;
  limit?: number;
}

// ── Driver ─────────────────────────────────────────────────────────────────
export type DriverStatus = 'active' | 'suspended' | 'inactive';

export const DRIVER_STATUSES: DriverStatus[] = ['active', 'suspended', 'inactive'];
export const DRIVER_STATUS_LABELS: Record<DriverStatus, string> = {
  active: 'Active', suspended: 'Suspended', inactive: 'Inactive',
};

export interface Driver {
  id: string;
  contact_id: string | null;
  employee_id: string | null;
  contact_name: string | null;
  employee_name: string | null;
  licence_number: string | null;
  licence_classes: string[];
  licence_expiry: string | null;
  safety_score: number | null;
  status: DriverStatus;
  notes: string | null;
  assigned_vehicle_id: string | null;
  assigned_vehicle_plate: string | null;
  branch_id: string | null;
  company_id: string | null;
  incidents_count: number;
  fines_count: number;
  created_at: string;
}

export interface DriverInput {
  contact_id?: string | null;
  employee_id?: string | null;
  licence_number?: string | null;
  licence_classes?: string[];
  licence_expiry?: string | null;
  status?: DriverStatus;
  notes?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface DriverFilters {
  search?: string;
  status?: DriverStatus;
  page?: number;
  limit?: number;
}

// ── Fuel Logs ──────────────────────────────────────────────────────────────
export interface FuelLog {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  driver_id: string | null;
  litres: number;
  price_per_litre: number | null;
  total_cost: number | null;
  station: string | null;
  odometer_km: number | null;
  engine_hours: number | null;
  receipt_url: string | null;
  receipt_file_name: string | null;
  notes: string | null;
  logged_at: string | null;
  created_at: string;
}

export interface FuelLogInput {
  vehicle_id: string;
  driver_id?: string | null;
  litres: number;
  price_per_litre?: number | null;
  total_cost?: number | null;
  station?: string | null;
  odometer_km?: number | null;
  engine_hours?: number | null;
  receipt_url?: string | null;
  receipt_file_name?: string | null;
  notes?: string | null;
  logged_at?: string | null;
}

// ── Maintenance Plans ──────────────────────────────────────────────────────
export type MaintenancePlanStatus = 'overdue' | 'due_today' | 'due_soon' | 'on_track' | 'never_serviced';

export interface MaintenancePlan {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  name: string;
  trigger_days: number | null;
  trigger_km: number | null;
  trigger_hours: number | null;
  last_service_date: string | null;
  last_service_km: number | null;
  last_service_hours: number | null;
  status: MaintenancePlanStatus;
  created_at: string;
}

export interface MaintenancePlanInput {
  vehicle_id: string;
  name: string;
  trigger_days?: number | null;
  trigger_km?: number | null;
  trigger_hours?: number | null;
}

// ── Service Logs ───────────────────────────────────────────────────────────
export interface ServiceLog {
  id: string;
  vehicle_id: string;
  vehicle_plate: string | null;
  plan_id: string | null;
  service_date: string;
  odometer_km: number | null;
  engine_hours: number | null;
  cost: number | null;
  workshop: string | null;
  technician: string | null;
  parts_description: string | null;
  notes: string | null;
  created_at: string;
}

export interface ServiceLogInput {
  vehicle_id: string;
  plan_id?: string | null;
  service_date: string;
  odometer_km?: number | null;
  engine_hours?: number | null;
  cost?: number | null;
  workshop?: string | null;
  technician?: string | null;
  parts_description?: string | null;
  notes?: string | null;
}

// ── Alerts ─────────────────────────────────────────────────────────────────
export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type AlertStatus = 'active' | 'acknowledged' | 'resolved';
export type AlertType = 'speeding' | 'geofence_enter' | 'geofence_exit' | 'harsh_braking' | 'harsh_acceleration'
  | 'idle_too_long' | 'fuel_drop' | 'battery_low' | 'sos' | 'tampering' | 'tow' | 'maintenance_due' | 'document_expiry' | 'offline' | 'other';

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  speeding: 'Speeding', geofence_enter: 'Geofence Enter', geofence_exit: 'Geofence Exit',
  harsh_braking: 'Harsh Braking', harsh_acceleration: 'Harsh Acceleration', idle_too_long: 'Idle Too Long',
  fuel_drop: 'Fuel Drop', battery_low: 'Battery Low', sos: 'SOS', tampering: 'Tampering', tow: 'Tow',
  maintenance_due: 'Maintenance Due', document_expiry: 'Document Expiry', offline: 'Offline', other: 'Other',
};

export interface FleetAlert {
  id: string;
  vehicle_id: string;
  vehicle_plate: string;
  driver_name: string | null;
  alert_type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  message: string;
  lat: number | null;
  lng: number | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AlertFilters {
  search?: string;
  status?: AlertStatus;
  severity?: AlertSeverity;
  alert_type?: AlertType;
  vehicle_id?: string;
  page?: number;
  limit?: number;
}

// ── Geofences ──────────────────────────────────────────────────────────────
export type GeofenceType = 'circle' | 'polygon';

export interface Geofence {
  id: string;
  name: string;
  type: GeofenceType;
  geometry: unknown;
  radius_meters: number | null;
  speed_limit: number | null;
  assigned_vehicles: string[];
  assigned_groups: string[];
  time_window: unknown;
  is_active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface GeofenceInput {
  name: string;
  type: GeofenceType;
  geometry?: unknown;
  radius_meters?: number | null;
  speed_limit?: number | null;
  assigned_vehicles?: string[];
  assigned_groups?: string[];
  time_window?: unknown;
  is_active?: boolean;
  company_id?: string | null;
  branch_id?: string | null;
}

// ── Trips ──────────────────────────────────────────────────────────────────
export interface Trip {
  id: string;
  vehicle_id: string;
  vehicle_plate: string;
  driver_name: string | null;
  start_time: string;
  end_time: string | null;
  start_address: string | null;
  end_address: string | null;
  distance_km: number;
  max_speed: number;
  avg_speed: number;
  max_speed_kmh: number;
  avg_speed_kmh: number;
  duration_min: number;
  fuel_used: number | null;
  route_points: [number, number][] | null;
  status: string;
  created_at: string;
}

export interface TripFilters {
  vehicle_id?: string;
  driver_id?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

// ── Live Map ───────────────────────────────────────────────────────────────
export interface VehiclePosition {
  vehicle_id: string;
  plate: string;
  make: string;
  model: string;
  vehicle_type: string;
  powertrain: Powertrain;
  motion_status: MotionStatus;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  ignition: boolean;
  fuel_level: number | null;
  battery_pct: number | null;
  driver_name: string | null;
  address: string | null;
  last_contact: string;
  current_trip_id: string | null;
  branch_id: string | null;
  group_name: string | null;
}

// ── GPS Devices ────────────────────────────────────────────────────────────
export type DeviceStage = 'pending' | 'authorized' | 'unbound' | 'revoked';

export interface GpsDevice {
  id: string;
  imei: string;
  serial: string | null;
  model: string | null;
  protocol: string | null;
  firmware: string | null;
  sim_carrier: string | null;
  sim_number: string | null;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  status: 'pending' | 'authorized' | 'revoked';
  online: boolean;
  last_message_at: string | null;
  last_position: unknown;
  reporting_interval_seconds: number | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface UnclaimedDevice {
  imei_masked: string;
  protocol: string;
  first_seen: string;
  last_seen: string;
  online: boolean;
  messages: number;
}

export interface GpsDeviceInput {
  imei?: string;
  name?: string | null;
  notes?: string | null;
  serial?: string | null;
  model?: string | null;
  protocol?: string | null;
  vehicle_id?: string | null;
  sim_number?: string | null;
  sim_carrier?: string | null;
  reporting_interval_seconds?: number | null;
  company_id?: string | null;
  branch_id?: string | null;
}

// ── Rental Types ───────────────────────────────────────────────────────────
export type BookingStatus = 'draft' | 'confirmed' | 'checked_out' | 'checked_in' | 'completed' | 'cancelled';

export interface RentalBooking {
  id: string;
  code: string;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  class_id: string | null;
  customer_id: string;
  customer_name: string | null;
  branch_id_pickup: string | null;
  branch_id_return: string | null;
  status: BookingStatus;
  start_date: string;
  end_date: string;
  buffer_hours: number | null;
  deposit_amount: number | null;
  total_charges: number | null;
  notes: string | null;
  branch_id: string | null;
  company_id: string | null;
  created_at: string;
}

export interface BookingInput {
  vehicle_id?: string | null;
  class_id?: string | null;
  customer_id: string;
  branch_id_pickup?: string | null;
  branch_id_return?: string | null;
  start_date: string;
  end_date: string;
  buffer_hours?: number | null;
  notes?: string | null;
}

export interface BookingFilters {
  search?: string;
  status?: BookingStatus;
  customer_id?: string;
  vehicle_id?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface RentalContract {
  id: string;
  booking_id: string;
  terms: string | null;
  deposit_amount: number | null;
  driver_licence_verified: boolean;
  signed_at: string | null;
  created_at: string;
}

export interface RentalInspection {
  id: string;
  booking_id: string;
  inspection_type: 'check_out' | 'check_in';
  odometer_km: number | null;
  engine_hours: number | null;
  fuel_level: number | null;
  charge_level: number | null;
  damage_notes: string | null;
  photos: unknown;
  accessories: unknown;
  customer_signature_url: string | null;
  staff_signature_url: string | null;
  created_at: string;
}

export interface InspectionInput {
  booking_id: string;
  inspection_type: 'check_out' | 'check_in';
  odometer_km?: number | null;
  engine_hours?: number | null;
  fuel_level?: number | null;
  charge_level?: number | null;
  damage_notes?: string | null;
  photos?: unknown;
  accessories?: unknown;
  customer_signature_url?: string | null;
  staff_signature_url?: string | null;
}

export interface RentalCharge {
  id: string;
  booking_id: string;
  charge_type: string;
  description: string | null;
  amount: number;
  quantity: number | null;
  created_at: string;
}

export interface RentalTimesheet {
  id: string;
  booking_id: string;
  vehicle_id: string | null;
  operator_id: string | null;
  date: string;
  hours: number;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  approved_by: string | null;
  created_at: string;
}

// ── Dashboard ──────────────────────────────────────────────────────────────
export interface FleetDashboardData {
  vehicles: { total: number; active: number; archived: number };
  live_states: { moving: number; idle: number; parked: number; offline: number };
  alerts: { total: number; critical: number; high: number; medium: number; low: number };
  maintenance: { overdue: number; due_today: number; due_soon: number };
  costs_this_month: { fuel_cost: number; maintenance_cost: number; total_cost: number };
}

// ── Settings ───────────────────────────────────────────────────────────────
export type FleetSettings = Record<string, unknown>;

// ── Incidents ──────────────────────────────────────────────────────────────
export type IncidentType = 'accident' | 'fine' | 'violation' | 'complaint' | 'other';
export type IncidentStatus = 'open' | 'investigating' | 'resolved' | 'closed';

export interface Incident {
  id: string;
  vehicle_id: string | null;
  driver_id: string | null;
  incident_type: IncidentType;
  description: string | null;
  date: string | null;
  cost: number | null;
  status: IncidentStatus;
  notes: string | null;
  created_at: string;
}

// ── Query Keys ─────────────────────────────────────────────────────────────
export const fleetKeys = {
  all: ['fleet'] as const,
  vehicles: (f: VehicleFilters) => ['fleet', 'vehicles', ...scopeKey(), f] as const,
  vehicle: (id: string) => ['fleet', 'vehicle', ...scopeKey(), id] as const,
  vehicleTypes: () => ['fleet', 'vehicle-types', ...scopeKey()] as const,
  groups: () => ['fleet', 'groups', ...scopeKey()] as const,
  drivers: (f: DriverFilters) => ['fleet', 'drivers', ...scopeKey(), f] as const,
  driver: (id: string) => ['fleet', 'driver', ...scopeKey(), id] as const,
  devices: (stage?: string) => ['fleet', 'devices', ...scopeKey(), stage] as const,
  unclaimed: () => ['fleet', 'unclaimed', ...scopeKey()] as const,
  fuelLogs: (vehicleId?: string) => ['fleet', 'fuel-logs', ...scopeKey(), vehicleId] as const,
  maintenance: (vehicleId?: string) => ['fleet', 'maintenance', ...scopeKey(), vehicleId] as const,
  serviceLogs: (vehicleId?: string) => ['fleet', 'service-logs', ...scopeKey(), vehicleId] as const,
  alerts: (f: AlertFilters) => ['fleet', 'alerts', ...scopeKey(), f] as const,
  geofences: () => ['fleet', 'geofences', ...scopeKey()] as const,
  trips: (vehicleId?: string, f?: TripFilters) => ['fleet', 'trips', ...scopeKey(), vehicleId, f] as const,
  liveMap: () => ['fleet', 'live-map', ...scopeKey()] as const,
  dashboard: () => ['fleet', 'dashboard', ...scopeKey()] as const,
  settings: () => ['fleet', 'settings', ...scopeKey()] as const,
  bookings: (f: BookingFilters) => ['fleet', 'bookings', ...scopeKey(), f] as const,
  booking: (id: string) => ['fleet', 'booking', ...scopeKey(), id] as const,
  contracts: () => ['fleet', 'contracts', ...scopeKey()] as const,
  inspections: (bookingId?: string) => ['fleet', 'inspections', ...scopeKey(), bookingId] as const,
  charges: (bookingId?: string) => ['fleet', 'charges', ...scopeKey(), bookingId] as const,
  timesheets: () => ['fleet', 'timesheets', ...scopeKey()] as const,
};

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: fleetKeys.all });
}

// ── Vehicle Types Hooks ───────────────────────────────────────────────────
export function useVehicleTypes() {
  return useQuery({
    queryKey: fleetKeys.vehicleTypes(),
    queryFn: () => api.get<VehicleTypeRecord[]>('/fleet/vehicle-types'),
  });
}

export function useCreateVehicleType() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: { name: string; icon?: string; category?: string }) =>
      api.post<VehicleTypeRecord>('/fleet/vehicle-types', data),
    onSuccess: invalidate,
  });
}

// ── Groups Hooks ──────────────────────────────────────────────────────────
export function useGroups() {
  return useQuery({
    queryKey: fleetKeys.groups(),
    queryFn: () => api.get<FleetGroup[]>('/fleet/groups'),
  });
}

export function useCreateGroup() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: { name: string; description?: string }) =>
      api.post<FleetGroup>('/fleet/groups', data),
    onSuccess: invalidate,
  });
}

// ── Vehicle Hooks ─────────────────────────────────────────────────────────
export function useVehicles(filters: VehicleFilters) {
  return useInfiniteList<Vehicle>(
    ['fleet', 'vehicles', ...scopeKey(), filters],
    (page, limit) => api.get<PagedResponse<Vehicle>>(`/fleet/vehicles${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useVehicle(id: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.vehicle(id ?? ''),
    queryFn: () => api.get<Vehicle>(`/fleet/vehicles/${id}`),
    enabled: !!id,
  });
}

export function useCreateVehicle() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: VehicleInput) => api.post<Vehicle>('/fleet/vehicles', data),
    onSuccess: invalidate,
  });
}

export function useUpdateVehicle() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<VehicleInput> }) =>
      api.patch<Vehicle>(`/fleet/vehicles/${id}`, data),
    onSuccess: invalidate,
  });
}

export function useArchiveVehicle() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/fleet/vehicles/${id}/archive`, { reason }),
    onSuccess: invalidate,
  });
}

export function useRestoreVehicle() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/vehicles/${id}/restore`),
    onSuccess: invalidate,
  });
}

export function useDeleteVehicle() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/fleet/vehicles/${id}`),
    onSuccess: invalidate,
  });
}

export function useAssignDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ vehicleId, driverId }: { vehicleId: string; driverId: string }) =>
      api.post(`/fleet/vehicles/${vehicleId}/assign-driver`, { driver_id: driverId }),
    onSuccess: invalidate,
  });
}

export function useUnassignDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (vehicleId: string) => api.post(`/fleet/vehicles/${vehicleId}/unassign-driver`),
    onSuccess: invalidate,
  });
}

export function useVehicleTabs(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['fleet', 'vehicle-tabs', ...scopeKey(), vehicleId],
    queryFn: () => api.get(`/fleet/vehicles/${vehicleId}/tabs`),
    enabled: !!vehicleId,
  });
}

export function useAssignmentHistory(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['fleet', 'assignments', ...scopeKey(), vehicleId],
    queryFn: () => api.get(`/fleet/vehicles/${vehicleId}/assignments`),
    enabled: !!vehicleId,
  });
}

// ── Driver Hooks ──────────────────────────────────────────────────────────
export function useDrivers(filters: DriverFilters) {
  return useInfiniteList<Driver>(
    ['fleet', 'drivers', ...scopeKey(), filters],
    (page, limit) => api.get<PagedResponse<Driver>>(`/fleet/drivers${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useDriver(id: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.driver(id ?? ''),
    queryFn: () => api.get<Driver>(`/fleet/drivers/${id}`),
    enabled: !!id,
  });
}

export function useCreateDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: DriverInput) => api.post<Driver>('/fleet/drivers', data),
    onSuccess: invalidate,
  });
}

export function useUpdateDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<DriverInput> }) =>
      api.patch<Driver>(`/fleet/drivers/${id}`, data),
    onSuccess: invalidate,
  });
}

export function useDeleteDriver() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/fleet/drivers/${id}`),
    onSuccess: invalidate,
  });
}

// ── GPS Device Hooks ──────────────────────────────────────────────────────
export function useGpsDevices(stage?: DeviceStage) {
  return useInfiniteList<GpsDevice>(
    ['fleet', 'devices', ...scopeKey(), stage],
    (page, limit) => api.get<PagedResponse<GpsDevice>>(`/fleet/devices${toQueryString({ stage, page, limit })}`),
  );
}

export function useUnclaimedDevices() {
  return useQuery({
    queryKey: fleetKeys.unclaimed(),
    queryFn: () => api.get<UnclaimedDevice[]>('/fleet/devices/unclaimed'),
  });
}

export function useClaimDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (imei: string) => api.post<GpsDevice>('/fleet/devices/claim', { imei }),
    onSuccess: invalidate,
  });
}

export function useCreateGpsDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: GpsDeviceInput) => api.post<GpsDevice>('/fleet/gps-devices', data),
    onSuccess: invalidate,
  });
}

export function useAuthorizeDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/devices/${id}/authorize`),
    onSuccess: invalidate,
  });
}

export function useRevokeDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/devices/${id}/revoke`),
    onSuccess: invalidate,
  });
}

export function useBindDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ deviceId, vehicleId }: { deviceId: string; vehicleId: string }) =>
      api.post(`/fleet/devices/${deviceId}/bind`, { vehicle_id: vehicleId }),
    onSuccess: invalidate,
  });
}

export function useUnbindDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (deviceId: string) => api.post(`/fleet/devices/${deviceId}/unbind`),
    onSuccess: invalidate,
  });
}

export function useDeleteDevice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (deviceId: string) => api.delete(`/fleet/devices/${deviceId}`),
    onSuccess: invalidate,
  });
}

// ── Fuel Log Hooks ────────────────────────────────────────────────────────
export function useFuelLogs(vehicleId?: string) {
  return useInfiniteList<FuelLog>(
    ['fleet', 'fuel-logs', ...scopeKey(), vehicleId],
    (page, limit) =>
      api.get<PagedResponse<FuelLog>>(`/fleet/fuel-logs${toQueryString({ vehicle_id: vehicleId, page, limit })}`),
  );
}

export function useCreateFuelLog() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: FuelLogInput) => api.post<FuelLog>('/fleet/fuel-logs', data),
    onSuccess: invalidate,
  });
}

// ── Maintenance Hooks ─────────────────────────────────────────────────────
export function useMaintenancePlans(vehicleId?: string) {
  return useInfiniteList<MaintenancePlan>(
    ['fleet', 'maintenance', ...scopeKey(), vehicleId],
    (page, limit) =>
      api.get<PagedResponse<MaintenancePlan>>(`/fleet/maintenance${toQueryString({ vehicle_id: vehicleId, page, limit })}`),
  );
}

export function useCreateMaintenancePlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: MaintenancePlanInput) => api.post<MaintenancePlan>('/fleet/maintenance', data),
    onSuccess: invalidate,
  });
}

export function useServiceLogs(vehicleId?: string) {
  return useInfiniteList<ServiceLog>(
    ['fleet', 'service-logs', ...scopeKey(), vehicleId],
    (page, limit) =>
      api.get<PagedResponse<ServiceLog>>(`/fleet/service-logs${toQueryString({ vehicle_id: vehicleId, page, limit })}`),
  );
}

export function useCreateServiceLog() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: ServiceLogInput) => api.post<ServiceLog>('/fleet/service-logs', data),
    onSuccess: invalidate,
  });
}

// ── Alert Hooks ───────────────────────────────────────────────────────────
export function useAlerts(filters: AlertFilters) {
  return useInfiniteList<FleetAlert>(
    ['fleet', 'alerts', ...scopeKey(), filters],
    (page, limit) =>
      api.get<PagedResponse<FleetAlert>>(`/fleet/alerts${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useAcknowledgeAlert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/alerts/${id}/acknowledge`),
    onSuccess: invalidate,
  });
}

export function useResolveAlert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/alerts/${id}/resolve`),
    onSuccess: invalidate,
  });
}

// ── Geofence Hooks ────────────────────────────────────────────────────────
export function useGeofences() {
  return useInfiniteList<Geofence>(
    ['fleet', 'geofences', ...scopeKey()],
    (page, limit) =>
      api.get<PagedResponse<Geofence>>(`/fleet/geofences${toQueryString({ page, limit })}`),
  );
}

export function useCreateGeofence() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: GeofenceInput) => api.post<Geofence>('/fleet/geofences', data),
    onSuccess: invalidate,
  });
}

export function useUpdateGeofence() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<GeofenceInput> }) =>
      api.patch<Geofence>(`/fleet/geofences/${id}`, data),
    onSuccess: invalidate,
  });
}

// ── Trip Hooks ────────────────────────────────────────────────────────────
export function useTrips(vehicleId?: string, filters?: TripFilters) {
  return useInfiniteList<Trip>(
    ['fleet', 'trips', ...scopeKey(), vehicleId, filters],
    (page, limit) =>
      api.get<PagedResponse<Trip>>(`/fleet/trips${toQueryString({ vehicle_id: vehicleId, ...filters, page, limit })}`),
  );
}

// ── Live Map Hook ─────────────────────────────────────────────────────────
export function useLiveMap() {
  return useQuery({
    queryKey: fleetKeys.liveMap(),
    queryFn: () => api.get<VehiclePosition[]>('/fleet/live-map'),
  });
}

export function useVehicleState(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['fleet', 'vehicle-state', vehicleId],
    queryFn: () => api.get<VehiclePosition>(`/fleet/live-map/${vehicleId}`),
    enabled: !!vehicleId,
  });
}

// ── Dashboard Hook ────────────────────────────────────────────────────────
export function useFleetDashboard() {
  return useQuery({
    queryKey: fleetKeys.dashboard(),
    queryFn: () => api.get<FleetDashboardData>('/fleet/dashboard'),
  });
}

// ── Settings Hooks ────────────────────────────────────────────────────────
export function useFleetSettings() {
  return useQuery({
    queryKey: fleetKeys.settings(),
    queryFn: () => api.get<FleetSettings>('/fleet/settings'),
  });
}

export function useUpdateFleetSetting() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      api.put<FleetSettings>('/fleet/settings', { key, value }),
    onSuccess: invalidate,
  });
}

// ── Rental Hooks ──────────────────────────────────────────────────────────
export function useRentalBookings(filters: BookingFilters) {
  return useInfiniteList<RentalBooking>(
    ['fleet', 'bookings', ...scopeKey(), filters],
    (page, limit) =>
      api.get<PagedResponse<RentalBooking>>(`/fleet/rental/bookings${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRentalBooking(id: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.booking(id ?? ''),
    queryFn: () => api.get<RentalBooking>(`/fleet/rental/bookings/${id}`),
    enabled: !!id,
  });
}

export function useCreateBooking() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: BookingInput) => api.post<RentalBooking>('/fleet/rental/bookings', data),
    onSuccess: invalidate,
  });
}

export function useUpdateBooking() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<BookingInput> }) =>
      api.patch<RentalBooking>(`/fleet/rental/bookings/${id}`, data),
    onSuccess: invalidate,
  });
}

export function useRentalContracts() {
  return useQuery({
    queryKey: fleetKeys.contracts(),
    queryFn: () => api.get<RentalContract[]>('/fleet/rental/contracts'),
  });
}

export function useRentalInspections(bookingId?: string) {
  return useQuery({
    queryKey: fleetKeys.inspections(bookingId),
    queryFn: () => api.get<RentalInspection[]>(`/fleet/rental/inspections${toQueryString({ booking_id: bookingId })}`),
    enabled: !!bookingId,
  });
}

export function useCreateInspection() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: InspectionInput) => api.post<RentalInspection>('/fleet/rental/inspections', data),
    onSuccess: invalidate,
  });
}

export function useRentalCharges(bookingId?: string) {
  return useQuery({
    queryKey: fleetKeys.charges(bookingId),
    queryFn: () => api.get<RentalCharge[]>(`/fleet/rental/charges${toQueryString({ booking_id: bookingId })}`),
    enabled: !!bookingId,
  });
}

export function useRentalTimesheets() {
  return useInfiniteList<RentalTimesheet>(
    ['fleet', 'timesheets', ...scopeKey()],
    (page, limit) =>
      api.get<PagedResponse<RentalTimesheet>>(`/fleet/rental/timesheets${toQueryString({ page, limit })}`),
  );
}

export function useApproveTimesheet() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post(`/fleet/rental/timesheets/${id}/approve`),
    onSuccess: invalidate,
  });
}

// ── WebSocket Hook ────────────────────────────────────────────────────────
// ── History Types ──────────────────────────────────────────────────────
export interface VehicleSummary {
  vehicle: { id: string; plate: string; make: string; model: string; powertrain: string };
  from: string;
  to: string;
  tz: string;
  distance_km: number;
  trip_distance_km: number;
  gps_distance_km: number;
  trips: {
    count: number;
    driving_seconds: number;
    idle_seconds: number;
    max_speed: number;
    avg_speed: number;
  };
  stops: StopSummary;
  fuel: { count: number; litres: number; cost: number; litres_per_100km: number | null };
  charging: { count: number; kwh: number; cost: number; seconds: number; kwh_per_100km: number | null };
  alerts: { total: number; critical: number; high: number; medium: number; low: number; info: number; by_type: { alert_type: string; severity: string; count: number }[] };
  geofence_events: { event_type: string; count: number }[];
  services: { count: number; cost: number };
  costs: { total: number; by_type: { cost_type: string; amount: number }[] };
  incidents: { count: number; cost: number };
  days: DayRow[];
}

export interface RoutePoint {
  t: string;
  lat: number;
  lon: number;
  speed: number;
  bearing: number | null;
  ignition: boolean | null;
}

export interface RouteData {
  vehicle: { id: string; plate: string; make: string; model: string; powertrain: string };
  from: string;
  to: string;
  total_points: number;
  returned_points: number;
  thinned: boolean;
  distance_km: number;
  max_speed: number;
  bounds: { south: number; west: number; north: number; east: number } | null;
  points: RoutePoint[];
  stops: Stop[];
}

export interface Stop {
  start_time: string;
  end_time: string;
  duration_seconds: number;
  lat: number;
  lon: number;
  kind: 'parking' | 'idle';
  ongoing: boolean;
}

export interface StopSummary {
  parking_count: number;
  parking_seconds: number;
  idle_count: number;
  idle_seconds: number;
  longest_parking_seconds: number;
}

export interface TimelineItem {
  kind: string;
  at: string;
  end?: string | null;
  title: string;
  detail?: string | null;
  lat?: number | null;
  lon?: number | null;
  ref_id?: string | null;
  severity?: string | null;
  all_day?: boolean;
}

export interface TimelineData {
  from: string;
  to: string;
  total: number;
  data: TimelineItem[];
}

export interface StopsData {
  from: string;
  to: string;
  summary: StopSummary;
  data: Stop[];
}

export interface GeofenceEvent {
  id: string;
  occurred_at: string;
  event_type: string;
  lat: number;
  lon: number;
  speed: number;
  geofence_id: string;
  geofence_name: string;
}

export interface DayRow {
  day: string;
  trips: number;
  distance_km: number;
  driving_seconds: number;
  fuel_litres: number;
  fuel_cost: number;
  charging_kwh: number;
  alerts: number;
}

export interface FleetReportRow {
  vehicle_id: string;
  plate: string;
  make: string;
  model: string;
  powertrain: string;
  group_id: string | null;
  trips: number;
  distance_km: number;
  driving_seconds: number;
  idle_seconds: number;
  max_speed: number;
  parking_count: number;
  parking_seconds: number;
  fuel_litres: number;
  fuel_cost: number;
  litres_per_100km: number | null;
  charging_kwh: number;
  charging_cost: number;
  alerts: number;
  serious_alerts: number;
  other_costs: number;
}

export interface FleetReportTotals {
  vehicles: number;
  trips: number;
  distance_km: number;
  driving_seconds: number;
  idle_seconds: number;
  parking_count: number;
  fuel_litres: number;
  fuel_cost: number;
  charging_kwh: number;
  charging_cost: number;
  alerts: number;
  other_costs: number;
}

export interface FleetReportData {
  from: string;
  to: string;
  totals: FleetReportTotals;
  data: FleetReportRow[];
}

export interface TripRouteData {
  trip: Record<string, unknown>;
  total_points: number;
  returned_points: number;
  thinned: boolean;
  distance_km: number;
  bounds: { south: number; west: number; north: number; east: number } | null;
  points: RoutePoint[];
}

export interface GeofenceEventsData {
  from: string;
  to: string;
  data: GeofenceEvent[];
}

// ── History Query Keys ───────────────────────────────────────────────────
type HistoryRange = { from: string; to: string; tz: string };

function historyParams(range: HistoryRange, extra?: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  p.set('from', range.from);
  p.set('to', range.to);
  p.set('tz', range.tz);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
    }
  }
  return `?${p.toString()}`;
}

// ── History Hooks ────────────────────────────────────────────────────────

export function useVehicleSummary(vehicleId: string | undefined, range: HistoryRange | null) {
  return useQuery({
    queryKey: ['fleet', 'history', 'summary', ...scopeKey(), vehicleId, range?.from, range?.to],
    queryFn: () => api.get<VehicleSummary>(`/fleet/vehicles/${vehicleId}/history/summary${historyParams(range!)}`),
    enabled: !!vehicleId && !!range,
  });
}

export function useVehicleRoute(vehicleId: string | undefined, range: HistoryRange | null, maxPoints?: number) {
  return useQuery({
    queryKey: ['fleet', 'history', 'route', ...scopeKey(), vehicleId, range?.from, range?.to, maxPoints],
    queryFn: () => api.get<RouteData>(`/fleet/vehicles/${vehicleId}/history/route${historyParams(range!, { max_points: maxPoints })}`),
    enabled: !!vehicleId && !!range,
  });
}

export function useVehicleStops(vehicleId: string | undefined, range: HistoryRange | null) {
  return useQuery({
    queryKey: ['fleet', 'history', 'stops', ...scopeKey(), vehicleId, range?.from, range?.to],
    queryFn: () => api.get<StopsData>(`/fleet/vehicles/${vehicleId}/history/stops${historyParams(range!)}`),
    enabled: !!vehicleId && !!range,
  });
}

export function useVehicleTimeline(vehicleId: string | undefined, range: HistoryRange | null) {
  return useQuery({
    queryKey: ['fleet', 'history', 'timeline', ...scopeKey(), vehicleId, range?.from, range?.to],
    queryFn: () => api.get<TimelineData>(`/fleet/vehicles/${vehicleId}/history/timeline${historyParams(range!)}`),
    enabled: !!vehicleId && !!range,
  });
}

export function useVehicleGeofenceEvents(vehicleId: string | undefined, range: HistoryRange | null) {
  return useQuery({
    queryKey: ['fleet', 'history', 'geofence-events', ...scopeKey(), vehicleId, range?.from, range?.to],
    queryFn: () => api.get<GeofenceEventsData>(`/fleet/vehicles/${vehicleId}/history/geofence-events${historyParams(range!)}`),
    enabled: !!vehicleId && !!range,
  });
}

export function useTripRoute(tripId: string | undefined) {
  return useQuery({
    queryKey: ['fleet', 'trip-route', ...scopeKey(), tripId],
    queryFn: () => api.get<TripRouteData>(`/fleet/trips/${tripId}/route`),
    enabled: !!tripId,
  });
}

export function useFleetReport(range: HistoryRange | null, groupId?: string, vehicleId?: string) {
  return useQuery({
    queryKey: ['fleet', 'report', 'vehicles', ...scopeKey(), range?.from, range?.to, groupId, vehicleId],
    queryFn: () =>
      api.get<FleetReportData>(
        `/fleet/reports/vehicles${historyParams(range!, { group_id: groupId, vehicle_id: vehicleId })}`,
      ),
    enabled: !!range,
  });
}

export function useFleetReportCsvUrl(range: HistoryRange | null, groupId?: string): string | null {
  if (!range) return null;
  const params = historyParams(range, { group_id: groupId });
  return `/fleet/reports/vehicles/export.csv${params}`;
}

// ── WebSocket Hook ────────────────────────────────────────────────────────
export function useFleetSocket(handlers?: {
  onPositionUpdate?: (data: VehiclePosition) => void;
  onAlert?: (data: FleetAlert) => void;
  onDeviceStatus?: (data: { device_id: string; online: boolean }) => void;
  onDeviceDetected?: (data: UnclaimedDevice) => void;
  onDeviceClaimed?: (data: Record<string, unknown>) => void;
  onDeviceAuthorized?: (data: Record<string, unknown>) => void;
  onDeviceRevoked?: (data: Record<string, unknown>) => void;
  onDeviceBound?: (data: Record<string, unknown>) => void;
  onTripStarted?: (data: Record<string, unknown>) => void;
  onTripEnded?: (data: Record<string, unknown>) => void;
}) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = io(`${SOCKET_URL}/fleet`, {
      transports: ['websocket'],
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    if (handlers?.onPositionUpdate) {
      socket.on('vehicle_position', handlers.onPositionUpdate);
    }
    if (handlers?.onAlert) {
      socket.on('fleet_alert', handlers.onAlert);
    }
    if (handlers?.onDeviceStatus) {
      socket.on('gps_device_status', handlers.onDeviceStatus);
    }
    if (handlers?.onDeviceDetected) {
      socket.on('gps_device_detected', handlers.onDeviceDetected);
    }
    if (handlers?.onDeviceClaimed) {
      socket.on('gps_device_claimed', handlers.onDeviceClaimed);
    }
    if (handlers?.onDeviceAuthorized) {
      socket.on('gps_device_authorized', handlers.onDeviceAuthorized);
    }
    if (handlers?.onDeviceRevoked) {
      socket.on('gps_device_revoked', handlers.onDeviceRevoked);
    }
    if (handlers?.onDeviceBound) {
      socket.on('gps_device_bound', handlers.onDeviceBound);
    }
    if (handlers?.onTripStarted) {
      socket.on('trip_started', handlers.onTripStarted);
    }
    if (handlers?.onTripEnded) {
      socket.on('trip_ended', handlers.onTripEnded);
    }

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { connected, emit, socket: socketRef };
}
