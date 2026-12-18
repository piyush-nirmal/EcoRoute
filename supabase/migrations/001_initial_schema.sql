-- EcoRoute Mumbai — Supabase PostgreSQL Initial Schema & RLS Policies
-- Target: Thane West Neighbourhood Shared Delivery Pilot

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('business_owner', 'delivery_manager', 'delivery_rider', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Businesses
CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Grocery', 'Bakery', 'General Store', 'Pharmacy', 'Stationery', 'Other')),
  address TEXT NOT NULL,
  locality TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  gst_or_reg_no TEXT,
  logo_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Riders
CREATE TABLE IF NOT EXISTS riders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  license_no TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'on_route', 'offline')),
  home_locality TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Vehicles
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_no TEXT UNIQUE NOT NULL,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('electric_three_wheeler', 'two_wheeler', 'mini_van', 'cargo_e_bike')),
  label TEXT NOT NULL,
  max_weight_kg DOUBLE PRECISION NOT NULL,
  max_volume_l DOUBLE PRECISION NOT NULL,
  fuel_type TEXT NOT NULL CHECK (fuel_type IN ('electric', 'petrol', 'cng', 'diesel')),
  fuel_consumption_per_km DOUBLE PRECISION NOT NULL,
  emission_factor_kg_per_unit DOUBLE PRECISION NOT NULL,
  cost_per_km_inr DOUBLE PRECISION NOT NULL,
  base_dispatch_cost_inr DOUBLE PRECISION NOT NULL,
  assigned_rider_id UUID REFERENCES riders(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT UNIQUE NOT NULL,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  package_category TEXT NOT NULL CHECK (package_category IN ('fresh_bakery', 'groceries', 'household', 'pharmacy', 'stationery', 'fragile')),
  package_weight_kg DOUBLE PRECISION NOT NULL CHECK (package_weight_kg > 0),
  package_volume_l DOUBLE PRECISION NOT NULL CHECK (package_volume_l > 0),
  order_value_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'express', 'scheduled')),
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'eligible_pool' CHECK (status IN ('pending', 'eligible_pool', 'proposed', 'approved', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Order Locations
CREATE TABLE IF NOT EXISTS order_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  delivery_address TEXT NOT NULL,
  locality TEXT NOT NULL,
  delivery_lat DOUBLE PRECISION NOT NULL,
  delivery_lng DOUBLE PRECISION NOT NULL,
  geocoding_source TEXT NOT NULL DEFAULT 'local_thane_directory',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Pooling Groups
CREATE TABLE IF NOT EXISTS pooling_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  locality_cluster TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES profiles(id),
  proposed_vehicle_id UUID REFERENCES vehicles(id),
  status TEXT NOT NULL DEFAULT 'awaiting_approvals' CHECK (status IN ('draft', 'awaiting_approvals', 'approved', 'rejected', 'optimised', 'dispatched', 'completed')),
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_volume_l DOUBLE PRECISION NOT NULL DEFAULT 0,
  baseline_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  shared_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  distance_saved_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_duration_min DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_shared_cost_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  baseline_total_cost_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_savings_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  compatibility_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  constraint_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Pooling Group Orders
CREATE TABLE IF NOT EXISTS pooling_group_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pooling_group_id UUID NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (pooling_group_id, order_id)
);

-- 9. Route Plans
CREATE TABLE IF NOT EXISTS route_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_code TEXT UNIQUE NOT NULL,
  pooling_group_id UUID NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  rider_id UUID REFERENCES riders(id),
  algorithm_used TEXT NOT NULL DEFAULT 'nearest_neighbour_2opt_heuristic',
  is_feasible BOOLEAN NOT NULL DEFAULT TRUE,
  infeasibility_reason TEXT,
  suggested_alternative TEXT,
  total_distance_km DOUBLE PRECISION NOT NULL,
  baseline_distance_km DOUBLE PRECISION NOT NULL,
  estimated_duration_min DOUBLE PRECISION NOT NULL,
  max_duration_min DOUBLE PRECISION NOT NULL DEFAULT 120,
  total_weight_kg DOUBLE PRECISION NOT NULL,
  total_volume_l DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'assigned', 'in_progress', 'completed', 'cancelled')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Route Stops
CREATE TABLE IF NOT EXISTS route_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_plan_id UUID NOT NULL REFERENCES route_plans(id) ON DELETE CASCADE,
  stop_sequence INTEGER NOT NULL,
  stop_type TEXT NOT NULL CHECK (stop_type IN ('pickup', 'delivery')),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  locality TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  estimated_arrival_min DOUBLE PRECISION NOT NULL,
  leg_distance_km DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'arrived', 'completed', 'failed')),
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Business Approvals
CREATE TABLE IF NOT EXISTS business_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pooling_group_id UUID NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected')),
  decided_by UUID REFERENCES profiles(id),
  allocated_cost_inr DOUBLE PRECISION NOT NULL,
  baseline_cost_inr DOUBLE PRECISION NOT NULL,
  savings_inr DOUBLE PRECISION NOT NULL,
  comment TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (pooling_group_id, business_id)
);

-- 12. Cost Allocations
CREATE TABLE IF NOT EXISTS cost_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pooling_group_id UUID NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
  route_plan_id UUID REFERENCES route_plans(id) ON DELETE SET NULL,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  stop_count INTEGER NOT NULL,
  marginal_distance_km DOUBLE PRECISION NOT NULL,
  minimum_charge_inr DOUBLE PRECISION NOT NULL,
  allocated_cost_inr DOUBLE PRECISION NOT NULL,
  individual_baseline_cost_inr DOUBLE PRECISION NOT NULL,
  savings_inr DOUBLE PRECISION NOT NULL,
  allocation_method TEXT NOT NULL DEFAULT 'marginal_distance_with_minimum_floor',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (pooling_group_id, business_id)
);

-- 13. Delivery Events
CREATE TABLE IF NOT EXISTS delivery_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  route_plan_id UUID REFERENCES route_plans(id) ON DELETE SET NULL,
  rider_id UUID REFERENCES riders(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'failed')),
  notes TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Impact Records
CREATE TABLE IF NOT EXISTS impact_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pooling_group_id UUID REFERENCES pooling_groups(id) ON DELETE SET NULL,
  route_plan_id UUID REFERENCES route_plans(id) ON DELETE SET NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('estimated', 'actual_completed')),
  baseline_distance_km DOUBLE PRECISION NOT NULL,
  shared_distance_km DOUBLE PRECISION NOT NULL,
  distance_saved_km DOUBLE PRECISION NOT NULL,
  fuel_saved_litres DOUBLE PRECISION NOT NULL,
  co2_avoided_kg DOUBLE PRECISION NOT NULL,
  fuel_assumption_l_per_km DOUBLE PRECISION NOT NULL,
  emission_factor_kg_per_l DOUBLE PRECISION NOT NULL,
  data_source TEXT NOT NULL,
  assumptions_summary TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_id);
CREATE INDEX IF NOT EXISTS idx_orders_business_status ON orders(business_id, status);
CREATE INDEX IF NOT EXISTS idx_order_locations_locality ON order_locations(locality);
CREATE INDEX IF NOT EXISTS idx_pooling_orders_group ON pooling_group_orders(pooling_group_id);
CREATE INDEX IF NOT EXISTS idx_route_stops_plan ON route_stops(route_plan_id, stop_sequence);
CREATE INDEX IF NOT EXISTS idx_approvals_business ON business_approvals(business_id, decision);
CREATE INDEX IF NOT EXISTS idx_impact_type_date ON impact_records(record_type, recorded_at);

-- Row Level Security Policies
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_approvals ENABLE ROW LEVEL SECURITY;

-- Business owners only view/edit their own business and confidential orders
CREATE POLICY business_owner_select_own_business ON businesses
  FOR SELECT USING (owner_id = auth.uid());

CREATE POLICY business_owner_select_own_orders ON orders
  FOR SELECT USING (
    business_id IN (SELECT id FROM businesses WHERE owner_id = auth.uid())
  );

CREATE POLICY business_owner_select_own_allocations ON cost_allocations
  FOR SELECT USING (
    business_id IN (SELECT id FROM businesses WHERE owner_id = auth.uid())
  );
