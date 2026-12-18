import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';

const DB_PATH = path.resolve(process.cwd(), 'ecoroute.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('business_owner', 'delivery_manager', 'delivery_rider', 'admin')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Grocery', 'Bakery', 'General Store', 'Pharmacy', 'Stationery', 'Other')),
      address TEXT NOT NULL,
      locality TEXT NOT NULL,
      pickup_lat REAL NOT NULL,
      pickup_lng REAL NOT NULL,
      contact_phone TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      gst_or_reg_no TEXT,
      logo_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS riders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      license_no TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'on_route', 'offline')),
      home_locality TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      registration_no TEXT UNIQUE NOT NULL,
      vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('electric_three_wheeler', 'two_wheeler', 'mini_van', 'cargo_e_bike')),
      label TEXT NOT NULL,
      max_weight_kg REAL NOT NULL,
      max_volume_l REAL NOT NULL,
      fuel_type TEXT NOT NULL CHECK (fuel_type IN ('electric', 'petrol', 'cng', 'diesel')),
      fuel_consumption_per_km REAL NOT NULL,
      emission_factor_kg_per_unit REAL NOT NULL,
      cost_per_km_inr REAL NOT NULL,
      base_dispatch_cost_inr REAL NOT NULL,
      assigned_rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_code TEXT UNIQUE NOT NULL,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      package_category TEXT NOT NULL CHECK (package_category IN ('fresh_bakery', 'groceries', 'household', 'pharmacy', 'stationery', 'fragile')),
      package_weight_kg REAL NOT NULL CHECK (package_weight_kg > 0),
      package_volume_l REAL NOT NULL CHECK (package_volume_l > 0),
      order_value_inr REAL NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'express', 'scheduled')),
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'eligible_pool' CHECK (status IN ('pending', 'eligible_pool', 'proposed', 'approved', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_locations (
      id TEXT PRIMARY KEY,
      order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      pickup_address TEXT NOT NULL,
      pickup_lat REAL NOT NULL,
      pickup_lng REAL NOT NULL,
      delivery_address TEXT NOT NULL,
      locality TEXT NOT NULL,
      delivery_lat REAL NOT NULL,
      delivery_lng REAL NOT NULL,
      geocoding_source TEXT NOT NULL DEFAULT 'local_thane_directory',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pooling_groups (
      id TEXT PRIMARY KEY,
      group_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      locality_cluster TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES profiles(id),
      proposed_vehicle_id TEXT REFERENCES vehicles(id),
      status TEXT NOT NULL DEFAULT 'awaiting_approvals' CHECK (status IN ('draft', 'awaiting_approvals', 'approved', 'rejected', 'optimised', 'dispatched', 'completed')),
      total_orders INTEGER NOT NULL DEFAULT 0,
      total_weight_kg REAL NOT NULL DEFAULT 0,
      total_volume_l REAL NOT NULL DEFAULT 0,
      baseline_distance_km REAL NOT NULL DEFAULT 0,
      shared_distance_km REAL NOT NULL DEFAULT 0,
      distance_saved_km REAL NOT NULL DEFAULT 0,
      estimated_duration_min REAL NOT NULL DEFAULT 0,
      total_shared_cost_inr REAL NOT NULL DEFAULT 0,
      baseline_total_cost_inr REAL NOT NULL DEFAULT 0,
      estimated_savings_inr REAL NOT NULL DEFAULT 0,
      compatibility_score REAL NOT NULL DEFAULT 0,
      constraint_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pooling_group_orders (
      id TEXT PRIMARY KEY,
      pooling_group_id TEXT NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE (pooling_group_id, order_id)
    );

    CREATE TABLE IF NOT EXISTS route_plans (
      id TEXT PRIMARY KEY,
      route_code TEXT UNIQUE NOT NULL,
      pooling_group_id TEXT NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
      rider_id TEXT REFERENCES riders(id),
      algorithm_used TEXT NOT NULL DEFAULT 'nearest_neighbour_2opt_heuristic',
      is_feasible INTEGER NOT NULL DEFAULT 1,
      infeasibility_reason TEXT,
      suggested_alternative TEXT,
      total_distance_km REAL NOT NULL,
      baseline_distance_km REAL NOT NULL,
      estimated_duration_min REAL NOT NULL,
      max_duration_min REAL NOT NULL DEFAULT 120,
      total_weight_kg REAL NOT NULL,
      total_volume_l REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'assigned', 'in_progress', 'completed', 'cancelled')),
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_stops (
      id TEXT PRIMARY KEY,
      route_plan_id TEXT NOT NULL REFERENCES route_plans(id) ON DELETE CASCADE,
      stop_sequence INTEGER NOT NULL,
      stop_type TEXT NOT NULL CHECK (stop_type IN ('pickup', 'delivery')),
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      address TEXT NOT NULL,
      locality TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      estimated_arrival_min REAL NOT NULL,
      leg_distance_km REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'arrived', 'completed', 'failed')),
      completed_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS business_approvals (
      id TEXT PRIMARY KEY,
      pooling_group_id TEXT NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected')),
      decided_by TEXT REFERENCES profiles(id),
      allocated_cost_inr REAL NOT NULL,
      baseline_cost_inr REAL NOT NULL,
      savings_inr REAL NOT NULL,
      comment TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (pooling_group_id, business_id)
    );

    CREATE TABLE IF NOT EXISTS cost_allocations (
      id TEXT PRIMARY KEY,
      pooling_group_id TEXT NOT NULL REFERENCES pooling_groups(id) ON DELETE CASCADE,
      route_plan_id TEXT REFERENCES route_plans(id) ON DELETE SET NULL,
      business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      stop_count INTEGER NOT NULL,
      marginal_distance_km REAL NOT NULL,
      minimum_charge_inr REAL NOT NULL,
      allocated_cost_inr REAL NOT NULL,
      individual_baseline_cost_inr REAL NOT NULL,
      savings_inr REAL NOT NULL,
      allocation_method TEXT NOT NULL DEFAULT 'marginal_distance_with_minimum_floor',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (pooling_group_id, business_id)
    );

    CREATE TABLE IF NOT EXISTS delivery_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      route_plan_id TEXT REFERENCES route_plans(id) ON DELETE SET NULL,
      rider_id TEXT REFERENCES riders(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'failed')),
      notes TEXT,
      lat REAL,
      lng REAL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS impact_records (
      id TEXT PRIMARY KEY,
      pooling_group_id TEXT REFERENCES pooling_groups(id) ON DELETE SET NULL,
      route_plan_id TEXT REFERENCES route_plans(id) ON DELETE SET NULL,
      record_type TEXT NOT NULL CHECK (record_type IN ('estimated', 'actual_completed')),
      baseline_distance_km REAL NOT NULL,
      shared_distance_km REAL NOT NULL,
      distance_saved_km REAL NOT NULL,
      fuel_saved_litres REAL NOT NULL,
      co2_avoided_kg REAL NOT NULL,
      fuel_assumption_l_per_km REAL NOT NULL,
      emission_factor_kg_per_l REAL NOT NULL,
      data_source TEXT NOT NULL,
      assumptions_summary TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sustainability_config (
      id TEXT PRIMARY KEY,
      solo_petrol_l_per_km REAL NOT NULL DEFAULT 0.028,
      petrol_co2_kg_per_l REAL NOT NULL DEFAULT 2.31,
      electric_kwh_per_km REAL NOT NULL DEFAULT 0.065,
      india_grid_co2_kg_per_kwh REAL NOT NULL DEFAULT 0.71,
      cng_kg_per_km REAL NOT NULL DEFAULT 0.045,
      cng_co2_kg_per_kg REAL NOT NULL DEFAULT 2.75,
      road_tortuosity_factor REAL NOT NULL DEFAULT 1.28,
      urban_speed_kmph REAL NOT NULL DEFAULT 22.0,
      minimum_share_charge_inr REAL NOT NULL DEFAULT 45.0,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_id);
    CREATE INDEX IF NOT EXISTS idx_orders_business_status ON orders(business_id, status);
    CREATE INDEX IF NOT EXISTS idx_order_locations_locality ON order_locations(locality);
    CREATE INDEX IF NOT EXISTS idx_pooling_orders_group ON pooling_group_orders(pooling_group_id);
    CREATE INDEX IF NOT EXISTS idx_route_stops_plan ON route_stops(route_plan_id, stop_sequence);
    CREATE INDEX IF NOT EXISTS idx_approvals_business ON business_approvals(business_id, decision);
    CREATE INDEX IF NOT EXISTS idx_impact_type_date ON impact_records(record_type, recorded_at);
  `);

  const configCount = db.prepare('SELECT COUNT(*) as cnt FROM sustainability_config').get() as { cnt: number };
  if (configCount.cnt === 0) {
    db.prepare(`
      INSERT INTO sustainability_config (
        id, solo_petrol_l_per_km, petrol_co2_kg_per_l, electric_kwh_per_km,
        india_grid_co2_kg_per_kwh, cng_kg_per_km, cng_co2_kg_per_kg,
        road_tortuosity_factor, urban_speed_kmph, minimum_share_charge_inr, updated_at
      ) VALUES (?, 0.028, 2.31, 0.065, 0.71, 0.045, 2.75, 1.28, 22.0, 45.0, ?)
    `).run('default', new Date().toISOString());
  }

  seedDemoData();
  ensureDemoAdmin();
}

function ensureDemoAdmin() {
  const existingAdmin = db.prepare("SELECT id FROM profiles WHERE role = 'admin' LIMIT 1").get();
  if (existingAdmin) return;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
    VALUES (?, 'admin@demo.ecoroute.in', ?, 'Arjun Deshpande (Demo Admin)', '+91 98201 00001', 'admin', 1, ?, ?)
  `).run('u-admin-demo', hashPassword('Demo@2026!'), now, now);
}

function seedDemoData() {
  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM profiles').get() as { cnt: number };
  if (existingUsers.cnt > 0) return;

  const now = new Date();
  const iso = (daysAgo = 0, hourOffset = 0) => {
    const d = new Date(now.getTime() - daysAgo * 86400000 + hourOffset * 3600000);
    return d.toISOString();
  };

  const demoPassHash = hashPassword('Demo@2026!');

  // Users (Note: Admin is either verified via ADMIN_PASSCODE env or claimed on first run)
  const owner1Id = 'u-owner-greenbasket';
  const owner2Id = 'u-owner-freshbake';
  const owner3Id = 'u-owner-dailyneeds';
  const managerId = 'u-manager-thane';
  const rider1UserId = 'u-rider-rohan';
  const rider2UserId = 'u-rider-suresh';

  const insertProfile = db.prepare(`
    INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  insertProfile.run(owner1Id, 'greenbasket@demo.ecoroute.in', demoPassHash, 'Ananya Deshmukh (Demo)', '+91 98201 11201', 'business_owner', iso(30), iso(1));
  insertProfile.run(owner2Id, 'freshbake@demo.ecoroute.in', demoPassHash, 'Vikram Joshi (Demo)', '+91 98201 11202', 'business_owner', iso(28), iso(1));
  insertProfile.run(owner3Id, 'dailyneeds@demo.ecoroute.in', demoPassHash, 'Meera Sawant (Demo)', '+91 98201 11203', 'business_owner', iso(25), iso(1));
  insertProfile.run(managerId, 'manager@demo.ecoroute.in', demoPassHash, 'Siddharth Nair (Demo)', '+91 98201 22001', 'delivery_manager', iso(30), iso(0));
  insertProfile.run(rider1UserId, 'rohan.rider@demo.ecoroute.in', demoPassHash, 'Rohan Kulkarni (Demo)', '+91 98201 33001', 'delivery_rider', iso(29), iso(0));
  insertProfile.run(rider2UserId, 'suresh.rider@demo.ecoroute.in', demoPassHash, 'Suresh Patil (Demo)', '+91 98201 33002', 'delivery_rider', iso(26), iso(0));

  // Three Fictional Businesses in Thane West
  const biz1Id = 'biz-green-basket';
  const biz2Id = 'biz-freshbake';
  const biz3Id = 'biz-dailyneeds';

  const insertBiz = db.prepare(`
    INSERT INTO businesses (
      id, owner_id, name, category, address, locality, pickup_lat, pickup_lng,
      contact_phone, contact_email, gst_or_reg_no, verification_status, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', 1, ?, ?)
  `);

  insertBiz.run(
    biz1Id, owner1Id, 'Green Basket Grocery', 'Grocery',
    'Shop 4, Saraswati Niwas, Gokhale Road, Naupada, Thane West 400602',
    'Naupada', 19.1862, 72.9718, '+91 98201 11201', 'greenbasket@demo.ecoroute.in', 'DEMO-THN-GB01', iso(30), iso(1)
  );
  insertBiz.run(
    biz2Id, owner2Id, 'FreshBake Bakery', 'Bakery',
    'Shop 11, Ashoka Arcade, Service Road, Panch Pakhadi, Thane West 400602',
    'Panch Pakhadi', 19.1941, 72.9682, '+91 98201 11202', 'freshbake@demo.ecoroute.in', 'DEMO-THN-FB02', iso(28), iso(1)
  );
  insertBiz.run(
    biz3Id, owner3Id, 'DailyNeeds Store', 'General Store',
    'Plot 7, Ground Floor, LBS Marg, Teen Hath Naka, Thane West 400604',
    'Teen Hath Naka', 19.1838, 72.9631, '+91 98201 11203', 'dailyneeds@demo.ecoroute.in', 'DEMO-THN-DN03', iso(25), iso(1)
  );

  // Riders
  const rider1Id = 'rdr-rohan';
  const rider2Id = 'rdr-suresh';
  const insertRider = db.prepare(`
    INSERT INTO riders (id, user_id, full_name, phone, license_no, verification_status, availability_status, home_locality, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?)
  `);
  insertRider.run(rider1Id, rider1UserId, 'Rohan Kulkarni (Demo)', '+91 98201 33001', 'MH04-2021-0048192', 'available', 'Naupada', iso(29), iso(0));
  insertRider.run(rider2Id, rider2UserId, 'Suresh Patil (Demo)', '+91 98201 33002', 'MH04-2020-0091244', 'available', 'Panch Pakhadi', iso(26), iso(0));

  // Vehicles
  const vehEvId = 'veh-ev-cargo-01';
  const vehBikeId = 'veh-petrol-2w-02';
  const vehCngId = 'veh-cng-van-03';
  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (
      id, registration_no, vehicle_type, label, max_weight_kg, max_volume_l,
      fuel_type, fuel_consumption_per_km, emission_factor_kg_per_unit,
      cost_per_km_inr, base_dispatch_cost_inr, assigned_rider_id, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `);
  insertVehicle.run(vehEvId, 'MH-04-EV-4102', 'electric_three_wheeler', 'Piaggio Ape E-City Cargo (EV)', 320, 950, 'electric', 0.065, 0.71, 8.5, 55, rider1Id, iso(30), iso(0));
  insertVehicle.run(vehBikeId, 'MH-04-AB-8821', 'two_wheeler', 'Honda Activa Utility Carrier', 35, 95, 'petrol', 0.028, 2.31, 6.2, 35, rider2Id, iso(28), iso(0));
  insertVehicle.run(vehCngId, 'MH-04-CN-2019', 'mini_van', 'Maruti Eeco Cargo CNG', 450, 1400, 'cng', 0.045, 2.75, 11.0, 80, null, iso(25), iso(0));

  // 12 Fictional Sample Orders across Naupada, Panch Pakhadi, Teen Hath Naka, Vartak Nagar
  // Orders 1-8: Ready in eligible_pool for live matching & route optimisation demo
  // Orders 9-10: In an active awaiting_approvals pooling proposal (POOL-THN-101)
  // Orders 11-12: Part of a completed historical shared delivery (RTE-THN-098) for real completed analytics
  const sampleOrders = [
    {
      id: 'ord-01', code: 'ORD-THN-1001', bizId: biz1Id,
      customer: 'Priya Kulkarni (Sample)', phone: '+91 98190 40101',
      cat: 'groceries', weight: 6.4, vol: 22, value: 1240, priority: 'standard',
      wStart: '10:00', wEnd: '12:00', notes: 'Fresh leafy vegetables and pulses',
      status: 'eligible_pool',
      pickupAddr: 'Shop 4, Gokhale Road, Naupada', pLat: 19.1862, pLng: 72.9718,
      delAddr: 'Flat 302, Kalpavruksha CHSL, Ram Maruti Road, Naupada', locality: 'Naupada', dLat: 19.1889, dLng: 72.9742
    },
    {
      id: 'ord-02', code: 'ORD-THN-1002', bizId: biz1Id,
      customer: 'Rajeshwari Bhosale (Sample)', phone: '+91 98190 40102',
      cat: 'groceries', weight: 9.2, vol: 30, value: 1860, priority: 'standard',
      wStart: '10:15', wEnd: '12:15', notes: 'Monthly dry ration & cold pressed oil',
      status: 'eligible_pool',
      pickupAddr: 'Shop 4, Gokhale Road, Naupada', pLat: 19.1862, pLng: 72.9718,
      delAddr: 'B-14, Chandan Residency, Panch Pakhadi', locality: 'Panch Pakhadi', dLat: 19.1932, dLng: 72.9706
    },
    {
      id: 'ord-03', code: 'ORD-THN-1003', bizId: biz1Id,
      customer: 'Nitin Gokhale (Sample)', phone: '+91 98190 40103',
      cat: 'groceries', weight: 5.5, vol: 18, value: 940, priority: 'scheduled',
      wStart: '10:30', wEnd: '12:30', notes: 'Call on arrival at gate',
      status: 'eligible_pool',
      pickupAddr: 'Shop 4, Gokhale Road, Naupada', pLat: 19.1862, pLng: 72.9718,
      delAddr: 'A-401, Maitri Park, Vartak Nagar', locality: 'Vartak Nagar', dLat: 19.2046, dLng: 72.9593
    },
    {
      id: 'ord-04', code: 'ORD-THN-1004', bizId: biz2Id,
      customer: 'Snehal Patwardhan (Sample)', phone: '+91 98190 40104',
      cat: 'fresh_bakery', weight: 2.3, vol: 12, value: 780, priority: 'express',
      wStart: '10:00', wEnd: '11:45', notes: 'Keep upright, sourdough & pastries',
      status: 'eligible_pool',
      pickupAddr: 'Shop 11, Service Road, Panch Pakhadi', pLat: 19.1941, pLng: 72.9682,
      delAddr: 'Flat 105, Shanti Sadan, Naupada', locality: 'Naupada', dLat: 19.1904, dLng: 72.9733
    },
    {
      id: 'ord-05', code: 'ORD-THN-1005', bizId: biz2Id,
      customer: 'Amol Shinde (Sample)', phone: '+91 98190 40105',
      cat: 'fresh_bakery', weight: 3.1, vol: 14, value: 1120, priority: 'standard',
      wStart: '10:15', wEnd: '12:00', notes: 'Birthday cake box and croissants',
      status: 'eligible_pool',
      pickupAddr: 'Shop 11, Service Road, Panch Pakhadi', pLat: 19.1941, pLng: 72.9682,
      delAddr: 'Row House 8, Devdaya Nagar, Vartak Nagar', locality: 'Vartak Nagar', dLat: 19.2072, dLng: 72.9619
    },
    {
      id: 'ord-06', code: 'ORD-THN-1006', bizId: biz2Id,
      customer: 'Kavita Menon (Sample)', phone: '+91 98190 40106',
      cat: 'fresh_bakery', weight: 1.8, vol: 10, value: 560, priority: 'standard',
      wStart: '10:30', wEnd: '12:30', notes: 'Whole wheat loaves',
      status: 'eligible_pool',
      pickupAddr: 'Shop 11, Service Road, Panch Pakhadi', pLat: 19.1941, pLng: 72.9682,
      delAddr: 'Flat 604, Prestige Towers, Teen Hath Naka', locality: 'Teen Hath Naka', dLat: 19.1856, dLng: 72.9647
    },
    {
      id: 'ord-07', code: 'ORD-THN-1007', bizId: biz3Id,
      customer: 'Harshad Kadam (Sample)', phone: '+91 98190 40107',
      cat: 'household', weight: 8.5, vol: 28, value: 1490, priority: 'standard',
      wStart: '10:00', wEnd: '12:15', notes: 'Detergent pack and kitchen supplies',
      status: 'eligible_pool',
      pickupAddr: 'Plot 7, LBS Marg, Teen Hath Naka', pLat: 19.1838, pLng: 72.9631,
      delAddr: 'Flat 202, Sai Krupa Apt, Teen Hath Naka', locality: 'Teen Hath Naka', dLat: 19.1821, dLng: 72.9612
    },
    {
      id: 'ord-08', code: 'ORD-THN-1008', bizId: biz3Id,
      customer: 'Deepali Sawant (Sample)', phone: '+91 98190 40108',
      cat: 'stationery', weight: 4.2, vol: 16, value: 890, priority: 'scheduled',
      wStart: '10:30', wEnd: '12:30', notes: 'Office printer reams and notebooks',
      status: 'eligible_pool',
      pickupAddr: 'Plot 7, LBS Marg, Teen Hath Naka', pLat: 19.1838, pLng: 72.9631,
      delAddr: 'C-502, Highland Park, Panch Pakhadi', locality: 'Panch Pakhadi', dLat: 19.1965, dLng: 72.9659
    },
    {
      id: 'ord-09', code: 'ORD-THN-1009', bizId: biz1Id,
      customer: 'Sandeep Rane (Sample)', phone: '+91 98190 40109',
      cat: 'groceries', weight: 7.1, vol: 24, value: 1380, priority: 'standard',
      wStart: '14:00', wEnd: '16:00', notes: 'Afternoon slot',
      status: 'proposed',
      pickupAddr: 'Shop 4, Gokhale Road, Naupada', pLat: 19.1862, pLng: 72.9718,
      delAddr: 'Flat 12, Vishwas CHS, Naupada', locality: 'Naupada', dLat: 19.1848, dLng: 72.9701
    },
    {
      id: 'ord-10', code: 'ORD-THN-1010', bizId: biz3Id,
      customer: 'Pooja Iyer (Sample)', phone: '+91 98190 40110',
      cat: 'household', weight: 5.8, vol: 19, value: 1050, priority: 'standard',
      wStart: '14:15', wEnd: '16:15', notes: 'Afternoon slot',
      status: 'proposed',
      pickupAddr: 'Plot 7, LBS Marg, Teen Hath Naka', pLat: 19.1838, pLng: 72.9631,
      delAddr: 'B-803, Gulmohar Heritage, Teen Hath Naka', locality: 'Teen Hath Naka', dLat: 19.1810, dLng: 72.9665
    },
    {
      id: 'ord-11', code: 'ORD-THN-1011', bizId: biz2Id,
      customer: 'Manish Verma (Sample)', phone: '+91 98190 40111',
      cat: 'fresh_bakery', weight: 2.9, vol: 11, value: 820, priority: 'standard',
      wStart: '08:00', wEnd: '09:30', notes: 'Morning bread batch delivered',
      status: 'delivered',
      pickupAddr: 'Shop 11, Service Road, Panch Pakhadi', pLat: 19.1941, pLng: 72.9682,
      delAddr: 'D-201, Kores Nakshatra, Vartak Nagar', locality: 'Vartak Nagar', dLat: 19.2028, dLng: 72.9571
    },
    {
      id: 'ord-12', code: 'ORD-THN-1012', bizId: biz1Id,
      customer: 'Sunita Chavan (Sample)', phone: '+91 98190 40112',
      cat: 'groceries', weight: 6.2, vol: 20, value: 1190, priority: 'standard',
      wStart: '08:15', wEnd: '09:45', notes: 'Morning dairy & produce delivered',
      status: 'delivered',
      pickupAddr: 'Shop 4, Gokhale Road, Naupada', pLat: 19.1862, pLng: 72.9718,
      delAddr: 'Flat 701, Suyog Residency, Panch Pakhadi', locality: 'Panch Pakhadi', dLat: 19.1978, dLng: 72.9691
    }
  ];

  const insertOrder = db.prepare(`
    INSERT INTO orders (
      id, order_code, business_id, customer_name, customer_phone, package_category,
      package_weight_kg, package_volume_l, order_value_inr, priority,
      window_start, window_end, notes, status, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  const insertLoc = db.prepare(`
    INSERT INTO order_locations (
      id, order_id, pickup_address, pickup_lat, pickup_lng,
      delivery_address, locality, delivery_lat, delivery_lng, geocoding_source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'thanewest_verified_coords', ?, ?)
  `);

  sampleOrders.forEach((o, idx) => {
    const t = o.status === 'delivered' ? iso(2, 0) : iso(0, -idx * 0.3);
    insertOrder.run(
      o.id, o.code, o.bizId, o.customer, o.phone, o.cat,
      o.weight, o.vol, o.value, o.priority, o.wStart, o.wEnd, o.notes, o.status, t, t
    );
    insertLoc.run(
      `loc-${o.id}`, o.id, o.pickupAddr, o.pLat, o.pLng,
      o.delAddr, o.locality, o.dLat, o.dLng, t, t
    );
  });

  // Seed 1 pending approval pooling group (POOL-THN-101)
  const pg1 = 'pg-demo-101';
  db.prepare(`
    INSERT INTO pooling_groups (
      id, group_code, title, locality_cluster, created_by, proposed_vehicle_id,
      status, total_orders, total_weight_kg, total_volume_l,
      baseline_distance_km, shared_distance_km, distance_saved_km,
      estimated_duration_min, total_shared_cost_inr, baseline_total_cost_inr,
      estimated_savings_inr, compatibility_score, constraint_notes, created_at, updated_at
    ) VALUES (?, 'POOL-THN-101', 'Afternoon Corridor: Naupada & Teen Hath Naka', 'Naupada · Teen Hath Naka', ?, ?, 'awaiting_approvals', 2, 12.9, 43, 4.18, 2.74, 1.44, 24, 126.29, 179.92, 53.63, 94, 'All time windows (14:00 to 16:15) and cargo loads verified compatible.', ?, ?)
  `).run(pg1, managerId, vehEvId, iso(0, -2), iso(0, -1));

  db.prepare(`INSERT INTO pooling_group_orders (id, pooling_group_id, order_id, business_id, created_at) VALUES (?, ?, ?, ?, ?)`).run('pgo-1', pg1, 'ord-09', biz1Id, iso(0, -2));
  db.prepare(`INSERT INTO pooling_group_orders (id, pooling_group_id, order_id, business_id, created_at) VALUES (?, ?, ?, ?, ?)`).run('pgo-2', pg1, 'ord-10', biz3Id, iso(0, -2));

  db.prepare(`
    INSERT INTO business_approvals (id, pooling_group_id, business_id, decision, decided_by, allocated_cost_inr, baseline_cost_inr, savings_inr, comment, decided_at, created_at, updated_at)
    VALUES (?, ?, ?, 'approved', ?, 64.15, 91.40, 27.25, 'Approved for afternoon EV dispatch', ?, ?, ?)
  `).run('app-1', pg1, biz1Id, owner1Id, iso(0, -1), iso(0, -2), iso(0, -1));
  db.prepare(`
    INSERT INTO business_approvals (id, pooling_group_id, business_id, decision, decided_by, allocated_cost_inr, baseline_cost_inr, savings_inr, comment, decided_at, created_at, updated_at)
    VALUES (?, ?, ?, 'pending', NULL, 62.14, 88.52, 26.38, NULL, NULL, ?, ?)
  `).run('app-2', pg1, biz3Id, iso(0, -2), iso(0, -2));

  db.prepare(`
    INSERT INTO cost_allocations (id, pooling_group_id, route_plan_id, business_id, stop_count, marginal_distance_km, minimum_charge_inr, allocated_cost_inr, individual_baseline_cost_inr, savings_inr, created_at, updated_at)
    VALUES (?, ?, NULL, ?, 2, 1.38, 45.0, 64.15, 91.40, 27.25, ?, ?)
  `).run('ca-1', pg1, biz1Id, iso(0, -2), iso(0, -2));
  db.prepare(`
    INSERT INTO cost_allocations (id, pooling_group_id, route_plan_id, business_id, stop_count, marginal_distance_km, minimum_charge_inr, allocated_cost_inr, individual_baseline_cost_inr, savings_inr, created_at, updated_at)
    VALUES (?, ?, NULL, ?, 2, 1.24, 45.0, 62.14, 88.52, 26.38, ?, ?)
  `).run('ca-2', pg1, biz3Id, iso(0, -2), iso(0, -2));

  // Seed 1 completed historical route (RTE-THN-098)
  const pgDone = 'pg-demo-098';
  const rteDone = 'rte-demo-098';
  db.prepare(`
    INSERT INTO pooling_groups (
      id, group_code, title, locality_cluster, created_by, proposed_vehicle_id,
      status, total_orders, total_weight_kg, total_volume_l,
      baseline_distance_km, shared_distance_km, distance_saved_km,
      estimated_duration_min, total_shared_cost_inr, baseline_total_cost_inr,
      estimated_savings_inr, compatibility_score, constraint_notes, created_at, updated_at
    ) VALUES (?, 'POOL-THN-098', 'Morning Fresh Run: Panch Pakhadi to Vartak Nagar', 'Naupada · Panch Pakhadi · Vartak Nagar', ?, ?, 'completed', 2, 9.1, 31, 6.84, 4.35, 2.49, 28, 139.98, 204.60, 64.62, 96, 'Completed pilot shared trip using EV three wheeler.', ?, ?)
  `).run(pgDone, managerId, vehEvId, iso(2, -1), iso(2, 1));

  db.prepare(`INSERT INTO pooling_group_orders (id, pooling_group_id, order_id, business_id, created_at) VALUES (?, ?, ?, ?, ?)`).run('pgo-3', pgDone, 'ord-11', biz2Id, iso(2, -1));
  db.prepare(`INSERT INTO pooling_group_orders (id, pooling_group_id, order_id, business_id, created_at) VALUES (?, ?, ?, ?, ?)`).run('pgo-4', pgDone, 'ord-12', biz1Id, iso(2, -1));

  db.prepare(`
    INSERT INTO route_plans (
      id, route_code, pooling_group_id, vehicle_id, rider_id, algorithm_used,
      is_feasible, total_distance_km, baseline_distance_km, estimated_duration_min,
      max_duration_min, total_weight_kg, total_volume_l, status, started_at, completed_at, created_at, updated_at
    ) VALUES (?, 'RTE-THN-098', ?, ?, ?, 'nearest_neighbour_2opt_heuristic', 1, 4.35, 6.84, 28, 120, 9.1, 31, 'completed', ?, ?, ?, ?)
  `).run(rteDone, pgDone, vehEvId, rider1Id, iso(2, 0), iso(2, 1), iso(2, -1), iso(2, 1));

  const stopsDone = [
    ['rs-1', rteDone, 1, 'pickup', 'ord-12', biz1Id, 'Shop 4, Gokhale Road, Naupada', 'Naupada', 19.1862, 72.9718, '08:15', '09:45', 0, 0],
    ['rs-2', rteDone, 2, 'pickup', 'ord-11', biz2Id, 'Shop 11, Service Road, Panch Pakhadi', 'Panch Pakhadi', 19.1941, 72.9682, '08:00', '09:30', 6.8, 1.23],
    ['rs-3', rteDone, 3, 'delivery', 'ord-12', biz1Id, 'Flat 701, Suyog Residency, Panch Pakhadi', 'Panch Pakhadi', 19.1978, 72.9691, '08:15', '09:45', 13.5, 0.56],
    ['rs-4', rteDone, 4, 'delivery', 'ord-11', biz2Id, 'D-201, Kores Nakshatra, Vartak Nagar', 'Vartak Nagar', 19.2028, 72.9571, '08:00', '09:30', 27.6, 2.56],
  ];
  const insertStop = db.prepare(`
    INSERT INTO route_stops (
      id, route_plan_id, stop_sequence, stop_type, order_id, business_id,
      address, locality, lat, lng, window_start, window_end,
      estimated_arrival_min, leg_distance_km, status, completed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)
  `);
  stopsDone.forEach((s) => insertStop.run(...s, iso(2, 1), iso(2, -1), iso(2, 1)));

  db.prepare(`
    INSERT INTO business_approvals (id, pooling_group_id, business_id, decision, decided_by, allocated_cost_inr, baseline_cost_inr, savings_inr, comment, decided_at, created_at, updated_at)
    VALUES (?, ?, ?, 'approved', ?, 71.40, 104.20, 32.80, 'Approved morning slot', ?, ?, ?)
  `).run('app-3', pgDone, biz1Id, owner1Id, iso(2, -1), iso(2, -1), iso(2, -1));
  db.prepare(`
    INSERT INTO business_approvals (id, pooling_group_id, business_id, decision, decided_by, allocated_cost_inr, baseline_cost_inr, savings_inr, comment, decided_at, created_at, updated_at)
    VALUES (?, ?, ?, 'approved', ?, 68.58, 100.40, 31.82, 'Approved morning bakery run', ?, ?, ?)
  `).run('app-4', pgDone, biz2Id, owner2Id, iso(2, -1), iso(2, -1), iso(2, -1));

  db.prepare(`
    INSERT INTO cost_allocations (id, pooling_group_id, route_plan_id, business_id, stop_count, marginal_distance_km, minimum_charge_inr, allocated_cost_inr, individual_baseline_cost_inr, savings_inr, created_at, updated_at)
    VALUES (?, ?, ?, ?, 2, 1.98, 45.0, 71.40, 104.20, 32.80, ?, ?)
  `).run('ca-3', pgDone, rteDone, biz1Id, iso(2, -1), iso(2, 1));
  db.prepare(`
    INSERT INTO cost_allocations (id, pooling_group_id, route_plan_id, business_id, stop_count, marginal_distance_km, minimum_charge_inr, allocated_cost_inr, individual_baseline_cost_inr, savings_inr, created_at, updated_at)
    VALUES (?, ?, ?, ?, 2, 1.77, 45.0, 68.58, 100.40, 31.82, ?, ?)
  `).run('ca-4', pgDone, rteDone, biz2Id, iso(2, -1), iso(2, 1));

  db.prepare(`
    INSERT INTO delivery_events (id, order_id, route_plan_id, rider_id, event_type, notes, lat, lng, created_at)
    VALUES (?, 'ord-11', ?, ?, 'delivered', 'Demo completed delivery', 19.2028, 72.9571, ?)
  `).run('de-1', rteDone, rider1Id, iso(2, 1));
  db.prepare(`
    INSERT INTO delivery_events (id, order_id, route_plan_id, rider_id, event_type, notes, lat, lng, created_at)
    VALUES (?, 'ord-12', ?, ?, 'delivered', 'Demo completed delivery', 19.1978, 72.9691, ?)
  `).run('de-2', rteDone, rider1Id, iso(2, 1));

  db.prepare(`
    INSERT INTO impact_records (
      id, pooling_group_id, route_plan_id, record_type,
      baseline_distance_km, shared_distance_km, distance_saved_km,
      fuel_saved_litres, co2_avoided_kg, fuel_assumption_l_per_km, emission_factor_kg_per_l,
      data_source, assumptions_summary, recorded_at, created_at
    ) VALUES (?, ?, ?, 'actual_completed', 6.84, 4.35, 2.49, 0.192, 0.242, 0.028, 2.31,
      'Completed pilot route RTE-THN-098 (Fictional Demo)',
      'Solo baseline: 2x petrol two wheelers (0.028 L/km, 2.31 kg CO2/L). Shared: EV cargo three wheeler (0.065 kWh/km, 0.71 kg CO2/kWh India CEA grid factor).',
      ?, ?)
  `).run('imp-1', pgDone, rteDone, iso(2, 1), iso(2, 1));

  db.prepare(`
    INSERT INTO impact_records (
      id, pooling_group_id, route_plan_id, record_type,
      baseline_distance_km, shared_distance_km, distance_saved_km,
      fuel_saved_litres, co2_avoided_kg, fuel_assumption_l_per_km, emission_factor_kg_per_l,
      data_source, assumptions_summary, recorded_at, created_at
    ) VALUES (?, ?, NULL, 'estimated', 4.18, 2.74, 1.44, 0.117, 0.144, 0.028, 2.31,
      'Proposed pool POOL-THN-101 (Estimated)',
      'Estimated savings pending second business approval and trip completion.',
      ?, ?)
  `).run('imp-2', pg1, iso(0, -1), iso(0, -1));

  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, 'delivery_manager', 'POOL_PROPOSED', 'pooling_group', ?, 'Created afternoon shared delivery proposal POOL-THN-101 for Naupada and Teen Hath Naka', ?)
  `).run('aud-1', managerId, pg1, iso(0, -2));
}
