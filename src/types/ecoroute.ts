export type UserRole = 'business_owner' | 'delivery_manager' | 'delivery_rider' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  businessId?: string | null;
  riderId?: string | null;
}

export interface BusinessRecord {
  id: string;
  owner_id?: string;
  owner_name?: string;
  owner_email?: string;
  name: string;
  category: 'Grocery' | 'Bakery' | 'General Store' | 'Pharmacy' | 'Stationery' | 'Other';
  address: string;
  locality: string;
  pickup_lat: number;
  pickup_lng: number;
  contact_phone?: string;
  contact_email?: string;
  gst_or_reg_no?: string | null;
  verification_status: 'pending' | 'verified' | 'rejected';
  is_demo: number;
  is_own?: boolean;
}

export interface OrderRecord {
  id: string;
  order_code: string;
  business_id: string;
  business_name: string;
  business_locality?: string;
  customer_name: string;
  customer_phone: string | null;
  package_category: 'fresh_bakery' | 'groceries' | 'household' | 'pharmacy' | 'stationery' | 'fragile';
  package_weight_kg: number;
  package_volume_l: number;
  order_value_inr: number | null;
  priority: 'standard' | 'express' | 'scheduled';
  window_start: string;
  window_end: string;
  notes?: string | null;
  status: string;
  is_demo: number;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  delivery_address: string;
  locality: string;
  delivery_lat: number;
  delivery_lng: number;
  geocoding_source?: string;
  created_at: string;
}

export interface VehicleRecord {
  id: string;
  registration_no: string;
  vehicle_type: string;
  label: string;
  max_weight_kg: number;
  max_volume_l: number;
  fuel_type: string;
  fuel_consumption_per_km: number;
  emission_factor_kg_per_unit: number;
  cost_per_km_inr: number;
  base_dispatch_cost_inr: number;
  assigned_rider_id?: string | null;
  assigned_rider_name?: string | null;
  status: string;
}

export interface RiderRecord {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  email?: string;
  license_no: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  availability_status: 'available' | 'on_route' | 'offline';
  home_locality: string;
  is_active?: number;
  assigned_vehicle_id?: string | null;
  assigned_vehicle_label?: string | null;
  assigned_vehicle_reg?: string | null;
  assigned_vehicle_fuel?: string | null;
  assigned_vehicle_max_weight_kg?: number | null;
  assigned_vehicle_max_volume_l?: number | null;
  assigned_vehicle_consumption_per_km?: number | null;
  assigned_vehicle_emission_factor?: number | null;
}

export interface CandidatePoolGroup {
  candidateKey: string;
  title: string;
  localityCluster: string;
  orderIds: string[];
  businesses: Array<{ id: string; name: string; orderCount: number }>;
  totalOrders: number;
  totalWeightKg: number;
  totalVolumeL: number;
  baselineDistanceKm: number;
  sharedDistanceKm: number;
  distanceSavedKm: number;
  estimatedDurationMin: number;
  totalSharedCostInr: number;
  baselineTotalCostInr: number;
  estimatedSavingsInr: number;
  compatibilityScore: number;
  packageCompatibilityNote: string;
  recommendedVehicleId: string;
  recommendedVehicleLabel: string;
  isFeasible: boolean;
  constraintNotes: string;
}

export interface RouteStopRecord {
  id: string;
  route_plan_id: string;
  stop_sequence: number;
  stop_type: 'pickup' | 'delivery';
  order_id: string;
  order_code: string;
  business_id: string;
  business_name: string;
  customer_name: string;
  customer_phone: string | null;
  package_category: string;
  package_weight_kg: number;
  address: string;
  locality: string;
  lat: number;
  lng: number;
  window_start: string;
  window_end: string;
  estimated_arrival_min: number;
  leg_distance_km: number;
  status: 'pending' | 'arrived' | 'completed' | 'failed';
  notes?: string | null;
}

export interface DeliveryEventRecord {
  id: string;
  order_id: string;
  order_code?: string | null;
  event_type: 'assigned' | 'picked_up' | 'in_transit' | 'delivered' | 'failed';
  notes?: string | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
}

export interface RoutePlanRecord {
  id: string;
  route_code: string;
  pooling_group_id: string;
  group_code: string;
  pool_title: string;
  pool_status: string;
  vehicle_id: string;
  vehicle_label: string;
  registration_no: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_l?: number;
  fuel_type: string;
  fuel_consumption_per_km?: number;
  emission_factor_kg_per_unit?: number;
  rider_id: string | null;
  rider_name: string | null;
  rider_phone: string | null;
  rider_license_no?: string | null;
  rider_availability?: 'available' | 'on_route' | 'offline' | null;
  rider_home_locality?: string | null;
  algorithm_used: string;
  is_feasible: number;
  infeasibility_reason: string | null;
  suggested_alternative: string | null;
  total_distance_km: number;
  baseline_distance_km: number;
  estimated_duration_min: number;
  max_duration_min: number;
  total_weight_kg: number;
  total_volume_l: number;
  status: 'planned' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
  stops: RouteStopRecord[];
  delivery_events?: DeliveryEventRecord[];
  created_at: string;
}
