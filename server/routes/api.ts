import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { db, hashPassword, verifyPassword } from '../db.ts';
import {
  requireAuth,
  requireRole,
  resolveUserContext,
  signSessionToken,
  type AuthedRequest,
  type UserRole,
} from '../services/auth.ts';
import { geocodeThaneAddress } from '../services/geocoding.ts';
import {
  calculateCostAllocations,
  calculateImpactMetrics,
  findCompatiblePoolGroups,
  optimiseRoutePlan,
  round2,
  type OrderForLogistics,
  type SustainabilityConfig,
  type VehicleSpec,
} from '../services/logistics.ts';

export const apiRouter = Router();

function getSustainabilityConfig(): SustainabilityConfig {
  return db.prepare('SELECT * FROM sustainability_config WHERE id = ?').get('default') as SustainabilityConfig;
}

function logAudit(actorId: string | null, actorRole: string, action: string, entityType: string, entityId: string, details: string) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), actorId, actorRole, action, entityType, entityId, details, new Date().toISOString());
}

function getOrdersForLogistics(orderIds: string[]): OrderForLogistics[] {
  if (orderIds.length === 0) return [];
  const placeholders = orderIds.map(() => '?').join(',');
  return db.prepare(`
    SELECT
      o.id, o.order_code, o.business_id, b.name as business_name,
      o.package_category, o.package_weight_kg, o.package_volume_l, o.priority,
      o.window_start, o.window_end,
      ol.pickup_address, ol.pickup_lat, ol.pickup_lng,
      ol.delivery_address, ol.locality, ol.delivery_lat, ol.delivery_lng
    FROM orders o
    JOIN businesses b ON b.id = o.business_id
    JOIN order_locations ol ON ol.order_id = o.id
    WHERE o.id IN (${placeholders})
  `).all(...orderIds) as OrderForLogistics[];
}

// ============================================================================
// PUBLIC SUMMARY & AUTH ROUTES
// ============================================================================

apiRouter.get('/public/summary', (_req, res: Response) => {
  const bizCount = (db.prepare("SELECT COUNT(*) as c FROM businesses WHERE verification_status = 'verified'").get() as { c: number }).c;
  const orderCount = (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c;
  const completedRoutes = (db.prepare("SELECT COUNT(*) as c FROM route_plans WHERE status = 'completed'").get() as { c: number }).c;
  const actualImpact = db.prepare(`
    SELECT
      COALESCE(SUM(distance_saved_km), 0) as distance_saved_km,
      COALESCE(SUM(fuel_saved_litres), 0) as fuel_saved_litres,
      COALESCE(SUM(co2_avoided_kg), 0) as co2_avoided_kg
    FROM impact_records WHERE record_type = 'actual_completed'
  `).get() as { distance_saved_km: number; fuel_saved_litres: number; co2_avoided_kg: number };

  const estimatedImpact = db.prepare(`
    SELECT
      COALESCE(SUM(distance_saved_km), 0) as distance_saved_km,
      COALESCE(SUM(fuel_saved_litres), 0) as fuel_saved_litres,
      COALESCE(SUM(co2_avoided_kg), 0) as co2_avoided_kg
    FROM impact_records WHERE record_type = 'estimated'
  `).get() as { distance_saved_km: number; fuel_saved_litres: number; co2_avoided_kg: number };

  res.json({
    verifiedBusinesses: bizCount,
    sampleOrders: orderCount,
    completedSharedRoutes: completedRoutes,
    actualImpact,
    estimatedImpact,
    pilotRegion: 'Thane West, Maharashtra',
  });
});

apiRouter.get('/auth/admin-status', (_req, res: Response) => {
  const adminRow = db.prepare("SELECT id FROM profiles WHERE role = 'admin' LIMIT 1").get();
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    hasAdminAccount: Boolean(adminRow),
    envPasscodeConfigured: envConfigured,
  });
});

const adminClaimSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(8).max(20),
  password: z.string().min(8).max(120),
});

apiRouter.post('/auth/admin-claim', (req, res: Response) => {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  if (envConfigured) {
    res.status(403).json({ error: 'Administrator passcode is managed via server configuration.' });
    return;
  }
  const existingAdmin = db.prepare("SELECT id FROM profiles WHERE role = 'admin' LIMIT 1").get();
  if (existingAdmin) {
    res.status(409).json({ error: 'Administrator account has already been claimed.' });
    return;
  }
  const parsed = adminClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid administrator details.' });
    return;
  }
  const { email, fullName, phone, password } = parsed.data;
  const dupEmail = db.prepare('SELECT id FROM profiles WHERE email = ?').get(email.toLowerCase());
  if (dupEmail) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)
  `).run(id, email.toLowerCase(), hashPassword(password), fullName, phone, now, now);

  logAudit(id, 'admin', 'ADMIN_CLAIMED', 'profile', id, `Administrator account claimed by ${email}`);
  const user = resolveUserContext(id)!;
  const token = signSessionToken(user);
  res.status(201).json({ token, user });
});

const loginSchema = z.object({
  email: z.string().min(3),
  password: z.string().min(1),
  loginMode: z.enum(['standard', 'admin_passcode']).optional(),
});

apiRouter.post('/auth/login', (req, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter valid email and password.' });
    return;
  }
  const { email, password, loginMode } = parsed.data;
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();

  if (loginMode === 'admin_passcode' && envPasscode) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }
    let adminProfile = db.prepare("SELECT id FROM profiles WHERE role = 'admin' LIMIT 1").get() as { id: string } | undefined;
    if (!adminProfile) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
        VALUES (?, ?, ?, 'Platform Administrator', '+91 98201 00001', 'admin', 1, ?, ?)
      `).run(id, email.toLowerCase().includes('@') ? email.toLowerCase() : 'admin@ecoroute.in', hashPassword(password), now, now);
      adminProfile = { id };
    }
    const user = resolveUserContext(adminProfile.id)!;
    const token = signSessionToken(user);
    logAudit(user.id, user.role, 'LOGIN', 'profile', user.id, 'Administrator signed in via passcode');
    res.json({ token, user });
    return;
  }

  const profile = db.prepare(`
    SELECT id, email, password_hash, full_name, role, is_active
    FROM profiles WHERE email = ?
  `).get(email.toLowerCase().trim()) as
    | { id: string; email: string; password_hash: string; full_name: string; role: UserRole; is_active: number }
    | undefined;

  if (!profile || !verifyPassword(password, profile.password_hash)) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }
  if (!profile.is_active) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const user = resolveUserContext(profile.id)!;
  const token = signSessionToken(user);
  logAudit(user.id, user.role, 'LOGIN', 'profile', user.id, `${user.role} signed in`);
  res.json({ token, user });
});

const demoLoginSchema = z.object({
  role: z.enum(['business_owner', 'delivery_manager', 'delivery_rider', 'admin']),
  email: z.string().email().optional(),
});

apiRouter.post('/auth/demo-login', (req, res: Response) => {
  const parsed = demoLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid demo role requested.' });
    return;
  }
  const { role, email } = parsed.data;
  const profile = email
    ? (db.prepare('SELECT id FROM profiles WHERE email = ? AND role = ? AND is_active = 1 LIMIT 1').get(email.toLowerCase(), role) as { id: string } | undefined)
    : (db.prepare("SELECT id FROM profiles WHERE role = ? AND is_active = 1 ORDER BY created_at ASC LIMIT 1").get(role) as { id: string } | undefined);

  if (!profile) {
    res.status(404).json({ error: `No active demo account found for role ${role}.` });
    return;
  }

  const user = resolveUserContext(profile.id);
  if (!user) {
    res.status(404).json({ error: 'Demo profile unavailable.' });
    return;
  }
  const token = signSessionToken(user);
  res.json({ token, user });
});

const registerSchema = z.object({
  role: z.enum(['business_owner', 'delivery_rider']),
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(8).max(20),
  // Business fields
  businessName: z.string().min(2).max(120).optional(),
  category: z.enum(['Grocery', 'Bakery', 'General Store', 'Pharmacy', 'Stationery', 'Other']).optional(),
  address: z.string().min(5).max(240).optional(),
  locality: z.string().min(2).max(80).optional(),
  gstOrRegNo: z.string().max(40).optional(),
  // Rider fields
  licenseNo: z.string().min(4).max(40).optional(),
  homeLocality: z.string().min(2).max(80).optional(),
});

apiRouter.post('/auth/register', async (req, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
    return;
  }
  const data = parsed.data;
  const existing = db.prepare('SELECT id FROM profiles WHERE email = ?').get(data.email.toLowerCase());
  if (existing) {
    res.status(409).json({ error: 'An account with this email is already registered.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const passHash = hashPassword(data.password);

  if (data.role === 'business_owner') {
    if (!data.businessName || !data.address || !data.locality) {
      res.status(400).json({ error: 'Business name, storefront address, and locality are required.' });
      return;
    }
    const geo = await geocodeThaneAddress(data.address, data.locality);
    const bizId = crypto.randomUUID();

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'business_owner', 1, ?, ?)
      `).run(userId, data.email.toLowerCase(), passHash, data.fullName, data.phone, now, now);

      db.prepare(`
        INSERT INTO businesses (
          id, owner_id, name, category, address, locality, pickup_lat, pickup_lng,
          contact_phone, contact_email, gst_or_reg_no, verification_status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)
      `).run(
        bizId, userId, data.businessName, data.category || 'Other', data.address,
        geo.locality, geo.lat, geo.lng, data.phone, data.email.toLowerCase(),
        data.gstOrRegNo || null, now, now
      );
    });
    tx();
    logAudit(userId, 'business_owner', 'BUSINESS_REGISTERED', 'business', bizId, `Registered ${data.businessName}`);
  } else {
    if (!data.licenseNo || !data.homeLocality) {
      res.status(400).json({ error: 'Driving license number and home locality are required for riders.' });
      return;
    }
    const riderId = crypto.randomUUID();
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO profiles (id, email, password_hash, full_name, phone, role, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'delivery_rider', 1, ?, ?)
      `).run(userId, data.email.toLowerCase(), passHash, data.fullName, data.phone, now, now);

      db.prepare(`
        INSERT INTO riders (id, user_id, full_name, phone, license_no, verification_status, availability_status, home_locality, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending', 'available', ?, ?, ?)
      `).run(riderId, userId, data.fullName, data.phone, data.licenseNo, data.homeLocality, now, now);
    });
    tx();
    logAudit(userId, 'delivery_rider', 'RIDER_REGISTERED', 'rider', riderId, `Registered rider ${data.fullName}`);
  }

  const user = resolveUserContext(userId)!;
  const token = signSessionToken(user);
  res.status(201).json({ token, user });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

// ============================================================================
// DASHBOARD
// ============================================================================

apiRouter.get('/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const isBiz = user.role === 'business_owner';

  const totalBusinesses = (db.prepare('SELECT COUNT(*) as c FROM businesses').get() as { c: number }).c;
  const verifiedBusinesses = (db.prepare("SELECT COUNT(*) as c FROM businesses WHERE verification_status = 'verified'").get() as { c: number }).c;

  const totalOrders = isBiz && user.businessId
    ? (db.prepare('SELECT COUNT(*) as c FROM orders WHERE business_id = ?').get(user.businessId) as { c: number }).c
    : (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c;

  const eligiblePoolOrders = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'eligible_pool'").get() as { c: number }).c;
  const activeSharedRoutes = (db.prepare("SELECT COUNT(*) as c FROM route_plans WHERE status IN ('planned', 'assigned', 'in_progress')").get() as { c: number }).c;
  const completedDeliveries = isBiz && user.businessId
    ? (db.prepare("SELECT COUNT(*) as c FROM orders WHERE business_id = ? AND status = 'delivered'").get(user.businessId) as { c: number }).c
    : (db.prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'delivered'").get() as { c: number }).c;

  const actualImpact = db.prepare(`
    SELECT
      COALESCE(SUM(distance_saved_km), 0) as distance_saved_km,
      COALESCE(SUM(fuel_saved_litres), 0) as fuel_saved_litres,
      COALESCE(SUM(co2_avoided_kg), 0) as co2_avoided_kg
    FROM impact_records WHERE record_type = 'actual_completed'
  `).get() as { distance_saved_km: number; fuel_saved_litres: number; co2_avoided_kg: number };

  const estimatedImpact = db.prepare(`
    SELECT
      COALESCE(SUM(distance_saved_km), 0) as distance_saved_km,
      COALESCE(SUM(fuel_saved_litres), 0) as fuel_saved_litres,
      COALESCE(SUM(co2_avoided_kg), 0) as co2_avoided_kg
    FROM impact_records WHERE record_type = 'estimated'
  `).get() as { distance_saved_km: number; fuel_saved_litres: number; co2_avoided_kg: number };

  const bizImpact = isBiz && user.businessId
    ? (db.prepare(`
        SELECT
          COALESCE(SUM(savings_inr), 0) as total_savings_inr,
          COALESCE(SUM(allocated_cost_inr), 0) as total_allocated_inr,
          COALESCE(SUM(individual_baseline_cost_inr), 0) as total_baseline_inr
        FROM cost_allocations WHERE business_id = ?
      `).get(user.businessId) as { total_savings_inr: number; total_allocated_inr: number; total_baseline_inr: number })
    : null;

  const pendingApprovalsCount = isBiz && user.businessId
    ? (db.prepare("SELECT COUNT(*) as c FROM business_approvals WHERE business_id = ? AND decision = 'pending'").get(user.businessId) as { c: number }).c
    : (db.prepare("SELECT COUNT(*) as c FROM business_approvals WHERE decision = 'pending'").get() as { c: number }).c;

  const recentActivities = db.prepare(`
    SELECT id, actor_role, action, entity_type, details, created_at
    FROM audit_logs
    ORDER BY created_at DESC LIMIT 8
  `).all();

  const ordersByLocality = db.prepare(`
    SELECT ol.locality, COUNT(*) as count
    FROM orders o
    JOIN order_locations ol ON ol.order_id = o.id
    ${isBiz && user.businessId ? 'WHERE o.business_id = ?' : ''}
    GROUP BY ol.locality
    ORDER BY count DESC
  `).all(...(isBiz && user.businessId ? [user.businessId] : []));

  res.json({
    metrics: {
      totalBusinesses,
      verifiedBusinesses,
      totalOrders,
      eligiblePoolOrders,
      activeSharedRoutes,
      completedDeliveries,
      pendingApprovalsCount,
      actualImpact,
      estimatedImpact,
      bizImpact,
    },
    recentActivities,
    ordersByLocality,
  });
});

// ============================================================================
// BUSINESSES
// ============================================================================

apiRouter.get('/businesses', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const rows = db.prepare(`
    SELECT b.*, p.full_name as owner_name, p.email as owner_email
    FROM businesses b
    JOIN profiles p ON p.id = b.owner_id
    ORDER BY b.created_at DESC
  `).all() as Array<Record<string, unknown>>;

  // Business owners see full details of their own business, and non-confidential directory info for partners
  const sanitized = rows.map((b) => {
    if (user.role === 'business_owner' && b.owner_id !== user.id) {
      return {
        id: b.id,
        name: b.name,
        category: b.category,
        address: b.address,
        locality: b.locality,
        pickup_lat: b.pickup_lat,
        pickup_lng: b.pickup_lng,
        verification_status: b.verification_status,
        is_demo: b.is_demo,
        is_own: false,
      };
    }
    return { ...b, is_own: b.owner_id === user.id };
  });
  res.json({ businesses: sanitized });
});

const businessUpdateSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.enum(['Grocery', 'Bakery', 'General Store', 'Pharmacy', 'Stationery', 'Other']),
  address: z.string().min(5).max(240),
  locality: z.string().min(2).max(80),
  pickupLat: z.number().optional(),
  pickupLng: z.number().optional(),
  contactPhone: z.string().min(8).max(20),
  contactEmail: z.string().email(),
  gstOrRegNo: z.string().max(40).optional(),
});

apiRouter.put('/businesses/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const biz = db.prepare('SELECT * FROM businesses WHERE id = ?').get(req.params.id) as { id: string; owner_id: string } | undefined;
  if (!biz) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }
  if (user.role !== 'admin' && biz.owner_id !== user.id) {
    res.status(403).json({ error: 'You can only edit your own business profile.' });
    return;
  }

  const parsed = businessUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business fields.' });
    return;
  }

  const d = parsed.data;
  let lat = d.pickupLat;
  let lng = d.pickupLng;
  if (lat === undefined || lng === undefined || Number.isNaN(lat) || Number.isNaN(lng)) {
    const geo = await geocodeThaneAddress(d.address, d.locality);
    lat = geo.lat;
    lng = geo.lng;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE businesses
    SET name = ?, category = ?, address = ?, locality = ?, pickup_lat = ?, pickup_lng = ?,
        contact_phone = ?, contact_email = ?, gst_or_reg_no = ?, updated_at = ?
    WHERE id = ?
  `).run(d.name, d.category, d.address, d.locality, lat, lng, d.contactPhone, d.contactEmail, d.gstOrRegNo || null, now, biz.id);

  logAudit(user.id, user.role, 'BUSINESS_UPDATED', 'business', biz.id, `Updated profile for ${d.name}`);
  const updated = db.prepare('SELECT * FROM businesses WHERE id = ?').get(biz.id);
  res.json({ business: updated });
});

apiRouter.patch('/businesses/:id/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const statusSchema = z.object({ status: z.enum(['verified', 'rejected', 'pending']) });
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  const biz = db.prepare('SELECT id, name FROM businesses WHERE id = ?').get(req.params.id) as { id: string; name: string } | undefined;
  if (!biz) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }
  db.prepare('UPDATE businesses SET verification_status = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.status,
    new Date().toISOString(),
    biz.id
  );
  logAudit(req.user!.id, req.user!.role, 'BUSINESS_VERIFICATION', 'business', biz.id, `${biz.name} marked ${parsed.data.status}`);
  res.json({ success: true });
});

// ============================================================================
// ORDERS
// ============================================================================

apiRouter.get('/orders', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const { search = '', status = 'all', locality = 'all', priority = 'all', sort = 'newest', page = '1', limit = '20' } = req.query as Record<string, string>;

  const where: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'business_owner') {
    if (!user.businessId) {
      res.json({ orders: [], total: 0, page: 1, totalPages: 1 });
      return;
    }
    where.push('o.business_id = ?');
    params.push(user.businessId);
  } else if (user.role === 'delivery_rider') {
    if (!user.riderId) {
      res.json({ orders: [], total: 0, page: 1, totalPages: 1 });
      return;
    }
    where.push(`o.id IN (
      SELECT DISTINCT rs.order_id FROM route_stops rs
      JOIN route_plans rp ON rp.id = rs.route_plan_id
      WHERE rp.rider_id = ?
    )`);
    params.push(user.riderId);
  }

  if (status && status !== 'all') {
    where.push('o.status = ?');
    params.push(status);
  }
  if (locality && locality !== 'all') {
    where.push('ol.locality = ?');
    params.push(locality);
  }
  if (priority && priority !== 'all') {
    where.push('o.priority = ?');
    params.push(priority);
  }
  if (search.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(o.order_code LIKE ? OR o.customer_name LIKE ? OR ol.delivery_address LIKE ? OR ol.locality LIKE ? OR b.name LIKE ?)');
    params.push(q, q, q, q, q);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql =
    sort === 'weight_desc'
      ? 'ORDER BY o.package_weight_kg DESC'
      : sort === 'window_asc'
      ? 'ORDER BY o.window_start ASC'
      : 'ORDER BY o.created_at DESC';

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;

  const countRow = db.prepare(`
    SELECT COUNT(*) as total
    FROM orders o
    JOIN businesses b ON b.id = o.business_id
    JOIN order_locations ol ON ol.order_id = o.id
    ${whereSql}
  `).get(...params) as { total: number };

  const rows = db.prepare(`
    SELECT
      o.*, b.name as business_name, b.locality as business_locality,
      ol.pickup_address, ol.pickup_lat, ol.pickup_lng,
      ol.delivery_address, ol.locality, ol.delivery_lat, ol.delivery_lng, ol.geocoding_source
    FROM orders o
    JOIN businesses b ON b.id = o.business_id
    JOIN order_locations ol ON ol.order_id = o.id
    ${whereSql}
    ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, limitNum, offset);

  res.json({
    orders: rows,
    total: countRow.total,
    page: pageNum,
    totalPages: Math.max(1, Math.ceil(countRow.total / limitNum)),
  });
});

const orderSchema = z.object({
  businessId: z.string().optional(),
  customerName: z.string().min(2).max(100),
  customerPhone: z.string().min(8).max(20),
  deliveryAddress: z.string().min(5).max(240),
  locality: z.string().min(2).max(80),
  deliveryLat: z.number().optional(),
  deliveryLng: z.number().optional(),
  packageCategory: z.enum(['fresh_bakery', 'groceries', 'household', 'pharmacy', 'stationery', 'fragile']),
  packageWeightKg: z.number().positive().max(400),
  packageVolumeL: z.number().positive().max(1200),
  orderValueInr: z.number().min(0).max(500000),
  priority: z.enum(['standard', 'express', 'scheduled']),
  windowStart: z.string().regex(/^\d{2}:\d{2}$/),
  windowEnd: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().max(300).optional(),
  eligibleForPool: z.boolean().optional(),
});

apiRouter.post('/orders', requireAuth, requireRole('business_owner', 'delivery_manager', 'admin'), async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
    return;
  }
  const d = parsed.data;
  if (d.windowStart >= d.windowEnd) {
    res.status(400).json({ error: 'Delivery window end time must be after start time.' });
    return;
  }

  const targetBizId = user.role === 'business_owner' ? user.businessId : (d.businessId || user.businessId);
  if (!targetBizId) {
    res.status(400).json({ error: 'Please select a business for this order.' });
    return;
  }
  const biz = db.prepare('SELECT * FROM businesses WHERE id = ?').get(targetBizId) as
    | { id: string; name: string; address: string; pickup_lat: number; pickup_lng: number }
    | undefined;
  if (!biz) {
    res.status(404).json({ error: 'Business not found.' });
    return;
  }

  let lat = d.deliveryLat;
  let lng = d.deliveryLng;
  let geoSource = 'manual_coordinates';
  if (lat === undefined || lng === undefined || Number.isNaN(lat) || Number.isNaN(lng)) {
    const geo = await geocodeThaneAddress(d.deliveryAddress, d.locality);
    lat = geo.lat;
    lng = geo.lng;
    geoSource = geo.source;
  }

  const orderId = crypto.randomUUID();
  const count = (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c;
  const orderCode = `ORD-THN-${1001 + count}`;
  const now = new Date().toISOString();
  const status = d.eligibleForPool === false ? 'pending' : 'eligible_pool';

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO orders (
        id, order_code, business_id, customer_name, customer_phone, package_category,
        package_weight_kg, package_volume_l, order_value_inr, priority,
        window_start, window_end, notes, status, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      orderId, orderCode, biz.id, d.customerName, d.customerPhone, d.packageCategory,
      d.packageWeightKg, d.packageVolumeL, d.orderValueInr, d.priority,
      d.windowStart, d.windowEnd, d.notes || null, status, now, now
    );

    db.prepare(`
      INSERT INTO order_locations (
        id, order_id, pickup_address, pickup_lat, pickup_lng,
        delivery_address, locality, delivery_lat, delivery_lng, geocoding_source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(), orderId, biz.address, biz.pickup_lat, biz.pickup_lng,
      d.deliveryAddress, d.locality, lat, lng, geoSource, now, now
    );
  });
  tx();

  logAudit(user.id, user.role, 'ORDER_CREATED', 'order', orderId, `Created ${orderCode} for ${biz.name} (${d.locality})`);
  res.status(201).json({ id: orderId, orderCode, status });
});

apiRouter.put('/orders/:id', requireAuth, requireRole('business_owner', 'delivery_manager', 'admin'), async (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as
    | { id: string; business_id: string; status: string; order_code: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (user.role === 'business_owner' && existing.business_id !== user.businessId) {
    res.status(403).json({ error: 'You cannot edit another business order.' });
    return;
  }
  if (['delivered', 'cancelled'].includes(existing.status)) {
    res.status(400).json({ error: `Cannot edit an order that is already ${existing.status}.` });
    return;
  }

  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
    return;
  }
  const d = parsed.data;
  if (d.windowStart >= d.windowEnd) {
    res.status(400).json({ error: 'Window end time must be after start time.' });
    return;
  }

  let lat = d.deliveryLat;
  let lng = d.deliveryLng;
  let geoSource = 'manual_coordinates';
  if (lat === undefined || lng === undefined || Number.isNaN(lat) || Number.isNaN(lng)) {
    const geo = await geocodeThaneAddress(d.deliveryAddress, d.locality);
    lat = geo.lat;
    lng = geo.lng;
    geoSource = geo.source;
  }

  const now = new Date().toISOString();
  const nextStatus = existing.status === 'pending' && d.eligibleForPool !== false
    ? 'eligible_pool'
    : existing.status === 'eligible_pool' && d.eligibleForPool === false
    ? 'pending'
    : existing.status;

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE orders
      SET customer_name = ?, customer_phone = ?, package_category = ?,
          package_weight_kg = ?, package_volume_l = ?, order_value_inr = ?,
          priority = ?, window_start = ?, window_end = ?, notes = ?, status = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.customerName, d.customerPhone, d.packageCategory,
      d.packageWeightKg, d.packageVolumeL, d.orderValueInr,
      d.priority, d.windowStart, d.windowEnd, d.notes || null, nextStatus, now, existing.id
    );

    db.prepare(`
      UPDATE order_locations
      SET delivery_address = ?, locality = ?, delivery_lat = ?, delivery_lng = ?, geocoding_source = ?, updated_at = ?
      WHERE order_id = ?
    `).run(d.deliveryAddress, d.locality, lat, lng, geoSource, now, existing.id);
  });
  tx();

  logAudit(user.id, user.role, 'ORDER_UPDATED', 'order', existing.id, `Updated ${existing.order_code}`);
  res.json({ success: true });
});

apiRouter.patch('/orders/:id/cancel', requireAuth, requireRole('business_owner', 'delivery_manager', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const existing = db.prepare('SELECT id, business_id, status, order_code FROM orders WHERE id = ?').get(req.params.id) as
    | { id: string; business_id: string; status: string; order_code: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (user.role === 'business_owner' && existing.business_id !== user.businessId) {
    res.status(403).json({ error: 'You cannot cancel another business order.' });
    return;
  }
  if (['delivered', 'picked_up', 'in_transit'].includes(existing.status)) {
    res.status(400).json({ error: 'Cannot cancel an order that is already in transit or delivered.' });
    return;
  }

  db.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(new Date().toISOString(), existing.id);
  logAudit(user.id, user.role, 'ORDER_CANCELLED', 'order', existing.id, `Cancelled ${existing.order_code}`);
  res.json({ success: true });
});

// ============================================================================
// SHARED DELIVERY POOL & MATCHING
// ============================================================================

apiRouter.get('/pool', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const eligibleRaw = db.prepare(`
    SELECT
      o.id, o.order_code, o.business_id, b.name as business_name, b.category as business_category,
      o.customer_name, o.customer_phone, o.order_value_inr,
      o.package_category, o.package_weight_kg, o.package_volume_l, o.priority,
      o.window_start, o.window_end, o.status,
      ol.pickup_address, ol.pickup_lat, ol.pickup_lng,
      ol.delivery_address, ol.locality, ol.delivery_lat, ol.delivery_lng
    FROM orders o
    JOIN businesses b ON b.id = o.business_id
    JOIN order_locations ol ON ol.order_id = o.id
    WHERE o.status = 'eligible_pool' AND b.verification_status = 'verified'
    ORDER BY o.window_start ASC
  `).all() as Array<OrderForLogistics & { customer_name: string; customer_phone: string; order_value_inr: number; business_category: string }>;

  const vehicles = db.prepare("SELECT * FROM vehicles WHERE status = 'active'").all() as VehicleSpec[];
  const config = getSustainabilityConfig();
  const candidateGroups = findCompatiblePoolGroups(eligibleRaw, vehicles, config);

  // Strict privacy isolation: business owners must never see another business's customer PII or order prices
  const eligibleOrders = eligibleRaw.map((o) => {
    const isOwn = user.role !== 'business_owner' || o.business_id === user.businessId;
    return {
      id: o.id,
      order_code: o.order_code,
      business_id: o.business_id,
      business_name: o.business_name,
      business_category: o.business_category,
      package_category: o.package_category,
      package_weight_kg: o.package_weight_kg,
      package_volume_l: o.package_volume_l,
      priority: o.priority,
      window_start: o.window_start,
      window_end: o.window_end,
      locality: o.locality,
      pickup_address: o.pickup_address,
      is_own_business: o.business_id === user.businessId,
      customer_name: isOwn ? o.customer_name : 'Protected Customer',
      order_value_inr: isOwn ? o.order_value_inr : null,
      delivery_address: isOwn ? o.delivery_address : `${o.locality} Drop Zone`,
    };
  });

  res.json({
    eligibleOrders,
    candidateGroups,
    vehicles,
  });
});

const proposePoolSchema = z.object({
  title: z.string().min(3).max(150),
  orderIds: z.array(z.string().min(1)).min(2),
  vehicleId: z.string().min(1),
});

apiRouter.post('/pool/propose', requireAuth, requireRole('delivery_manager', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const parsed = proposePoolSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Select at least 2 compatible orders and a vehicle.' });
    return;
  }

  const { title, orderIds, vehicleId } = parsed.data;
  const orders = getOrdersForLogistics(orderIds);
  if (orders.length < 2) {
    res.status(400).json({ error: 'At least 2 valid orders are required.' });
    return;
  }
  const bizSet = new Set(orders.map((o) => o.business_id));
  if (bizSet.size < 2) {
    res.status(400).json({ error: 'Shared delivery pool must include orders from at least 2 distinct businesses.' });
    return;
  }

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as VehicleSpec | undefined;
  if (!vehicle) {
    res.status(404).json({ error: 'Selected vehicle not found.' });
    return;
  }

  const config = getSustainabilityConfig();
  const routeRes = optimiseRoutePlan(orders, vehicle, config, 120);
  const costRes = calculateCostAllocations(orders, routeRes.totalDistanceKm, vehicle, config);
  const impactRes = calculateImpactMetrics(orders, routeRes.totalDistanceKm, vehicle, config);

  const groupId = crypto.randomUUID();
  const groupCount = (db.prepare('SELECT COUNT(*) as c FROM pooling_groups').get() as { c: number }).c;
  const groupCode = `POOL-THN-${102 + groupCount}`;
  const now = new Date().toISOString();
  const localities = Array.from(new Set(orders.map((o) => o.locality))).join(' · ');

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO pooling_groups (
        id, group_code, title, locality_cluster, created_by, proposed_vehicle_id,
        status, total_orders, total_weight_kg, total_volume_l,
        baseline_distance_km, shared_distance_km, distance_saved_km,
        estimated_duration_min, total_shared_cost_inr, baseline_total_cost_inr,
        estimated_savings_inr, compatibility_score, constraint_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_approvals', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      groupId, groupCode, title, localities, user.id, vehicle.id,
      orders.length, routeRes.totalWeightKg, routeRes.totalVolumeL,
      impactRes.baselineDistanceKm, routeRes.totalDistanceKm, impactRes.distanceSavedKm,
      routeRes.estimatedDurationMin, costRes.totalSharedCostInr, costRes.baselineTotalCostInr,
      round2(costRes.baselineTotalCostInr - costRes.totalSharedCostInr),
      routeRes.isFeasible ? 92 : 60,
      routeRes.isFeasible
        ? `Feasible with ${vehicle.label}. All time windows & payload constraints satisfied.`
        : `${routeRes.infeasibilityReason} ${routeRes.suggestedAlternative}`,
      now, now
    );

    for (const o of orders) {
      db.prepare(`
        INSERT INTO pooling_group_orders (id, pooling_group_id, order_id, business_id, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), groupId, o.id, o.business_id, now);
      db.prepare("UPDATE orders SET status = 'proposed', updated_at = ? WHERE id = ?").run(now, o.id);
    }

    for (const share of costRes.shares) {
      db.prepare(`
        INSERT INTO cost_allocations (
          id, pooling_group_id, route_plan_id, business_id, stop_count,
          marginal_distance_km, minimum_charge_inr, allocated_cost_inr,
          individual_baseline_cost_inr, savings_inr, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(), groupId, share.businessId, share.stopCount,
        share.marginalDistanceKm, share.minimumChargeInr, share.allocatedCostInr,
        share.individualBaselineCostInr, share.savingsInr, now, now
      );

      db.prepare(`
        INSERT INTO business_approvals (
          id, pooling_group_id, business_id, decision, decided_by,
          allocated_cost_inr, baseline_cost_inr, savings_inr, created_at, updated_at
        ) VALUES (?, ?, ?, 'pending', NULL, ?, ?, ?, ?, ?)
      `).run(
        crypto.randomUUID(), groupId, share.businessId,
        share.allocatedCostInr, share.individualBaselineCostInr, share.savingsInr, now, now
      );
    }

    db.prepare(`
      INSERT INTO impact_records (
        id, pooling_group_id, route_plan_id, record_type,
        baseline_distance_km, shared_distance_km, distance_saved_km,
        fuel_saved_litres, co2_avoided_kg, fuel_assumption_l_per_km, emission_factor_kg_per_l,
        data_source, assumptions_summary, recorded_at, created_at
      ) VALUES (?, ?, NULL, 'estimated', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(), groupId,
      impactRes.baselineDistanceKm, impactRes.sharedDistanceKm, impactRes.distanceSavedKm,
      impactRes.fuelSavedLitres, impactRes.co2AvoidedKg,
      config.solo_petrol_l_per_km, config.petrol_co2_kg_per_l,
      `Proposed pool ${groupCode} (Estimated)`, impactRes.assumptionsSummary, now, now
    );
  });
  tx();

  logAudit(user.id, user.role, 'POOL_PROPOSED', 'pooling_group', groupId, `Proposed ${groupCode} with ${orders.length} orders`);
  res.status(201).json({ id: groupId, groupCode, routeFeasible: routeRes.isFeasible });
});

// ============================================================================
// POOLING APPROVALS & COST ALLOCATIONS
// ============================================================================

apiRouter.get('/approvals', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const groups = db.prepare(`
    SELECT pg.*, v.label as vehicle_label, v.vehicle_type, v.max_weight_kg
    FROM pooling_groups pg
    LEFT JOIN vehicles v ON v.id = pg.proposed_vehicle_id
    ORDER BY pg.created_at DESC
  `).all() as Array<Record<string, unknown>>;

  const enriched = groups
    .map((g) => {
      const approvals = db.prepare(`
        SELECT ba.*, b.name as business_name, b.locality as business_locality, p.full_name as decided_by_name
        FROM business_approvals ba
        JOIN businesses b ON b.id = ba.business_id
        LEFT JOIN profiles p ON p.id = ba.decided_by
        WHERE ba.pooling_group_id = ?
      `).all(g.id) as Array<Record<string, unknown>>;

      if (user.role === 'business_owner') {
        const participates = approvals.some((a) => a.business_id === user.businessId);
        if (!participates) return null;
      }

      const orders = db.prepare(`
        SELECT o.id, o.order_code, o.business_id, b.name as business_name, ol.locality,
               o.package_category, o.package_weight_kg, o.window_start, o.window_end
        FROM pooling_group_orders pgo
        JOIN orders o ON o.id = pgo.order_id
        JOIN businesses b ON b.id = o.business_id
        JOIN order_locations ol ON ol.order_id = o.id
        WHERE pgo.pooling_group_id = ?
      `).all(g.id);

      return { ...g, approvals, orders };
    })
    .filter(Boolean);

  res.json({ proposals: enriched });
});

apiRouter.post('/approvals/:groupId/decide', requireAuth, requireRole('business_owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const decideSchema = z.object({
    businessId: z.string().optional(),
    decision: z.enum(['approved', 'rejected']),
    comment: z.string().max(240).optional(),
  });
  const parsed = decideSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid approval decision.' });
    return;
  }

  const targetBizId = user.role === 'business_owner' ? user.businessId : parsed.data.businessId;
  if (!targetBizId) {
    res.status(400).json({ error: 'Business ID is required.' });
    return;
  }

  const approval = db.prepare(`
    SELECT ba.*, pg.group_code
    FROM business_approvals ba
    JOIN pooling_groups pg ON pg.id = ba.pooling_group_id
    WHERE ba.pooling_group_id = ? AND ba.business_id = ?
  `).get(req.params.groupId, targetBizId) as { id: string; group_code: string } | undefined;

  if (!approval) {
    res.status(404).json({ error: 'Approval record not found for this business.' });
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE business_approvals
      SET decision = ?, decided_by = ?, comment = ?, decided_at = ?, updated_at = ?
      WHERE id = ?
    `).run(parsed.data.decision, user.id, parsed.data.comment || null, now, now, approval.id);

    const allApprovals = db.prepare('SELECT decision FROM business_approvals WHERE pooling_group_id = ?').all(req.params.groupId) as Array<{ decision: string }>;

    if (parsed.data.decision === 'rejected') {
      db.prepare("UPDATE pooling_groups SET status = 'rejected', updated_at = ? WHERE id = ?").run(now, req.params.groupId);
      db.prepare(`
        UPDATE orders SET status = 'eligible_pool', updated_at = ?
        WHERE id IN (SELECT order_id FROM pooling_group_orders WHERE pooling_group_id = ?)
      `).run(now, req.params.groupId);
    } else if (allApprovals.every((a) => a.decision === 'approved')) {
      db.prepare("UPDATE pooling_groups SET status = 'approved', updated_at = ? WHERE id = ?").run(now, req.params.groupId);
      db.prepare(`
        UPDATE orders SET status = 'approved', updated_at = ?
        WHERE id IN (SELECT order_id FROM pooling_group_orders WHERE pooling_group_id = ?)
      `).run(now, req.params.groupId);
    }
  });
  tx();

  logAudit(user.id, user.role, `POOL_${parsed.data.decision.toUpperCase()}`, 'pooling_group', req.params.groupId, `${approval.group_code} ${parsed.data.decision}`);
  res.json({ success: true });
});

apiRouter.get('/cost-allocations', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const groups = db.prepare(`
    SELECT pg.*, v.label as vehicle_label, v.cost_per_km_inr, v.base_dispatch_cost_inr
    FROM pooling_groups pg
    LEFT JOIN vehicles v ON v.id = pg.proposed_vehicle_id
    ORDER BY pg.created_at DESC
  `).all() as Array<Record<string, unknown>>;

  const result = groups
    .map((g) => {
      const shares = db.prepare(`
        SELECT ca.*, b.name as business_name, b.locality as business_locality
        FROM cost_allocations ca
        JOIN businesses b ON b.id = ca.business_id
        WHERE ca.pooling_group_id = ?
        ORDER BY ca.allocated_cost_inr DESC
      `).all(g.id) as Array<Record<string, unknown>>;

      if (user.role === 'business_owner') {
        const ownsOne = shares.some((s) => s.business_id === user.businessId);
        if (!ownsOne) return null;
      }

      const reconciledSum = round2(shares.reduce((s, x) => s + Number(x.allocated_cost_inr), 0));
      return { ...g, shares, reconciledSum };
    })
    .filter(Boolean);

  res.json({ allocations: result });
});

// ============================================================================
// ROUTE OPTIMISATION, MAP & DISPATCH
// ============================================================================

apiRouter.get('/routes', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const routes = db.prepare(`
    SELECT
      rp.*, pg.group_code, pg.title as pool_title, pg.status as pool_status,
      v.label as vehicle_label, v.registration_no, v.vehicle_type, v.max_weight_kg,
      v.max_volume_l, v.fuel_type, v.fuel_consumption_per_km, v.emission_factor_kg_per_unit,
      r.full_name as rider_name, r.phone as rider_phone, r.license_no as rider_license_no,
      r.availability_status as rider_availability, r.home_locality as rider_home_locality
    FROM route_plans rp
    JOIN pooling_groups pg ON pg.id = rp.pooling_group_id
    JOIN vehicles v ON v.id = rp.vehicle_id
    LEFT JOIN riders r ON r.id = rp.rider_id
    ORDER BY rp.created_at DESC
  `).all() as Array<Record<string, unknown>>;

  const filtered = routes
    .map((rt) => {
      if (user.role === 'delivery_rider' && rt.rider_id !== user.riderId) return null;

      const stops = db.prepare(`
        SELECT rs.*, o.order_code, o.customer_name, o.customer_phone, o.package_category, o.package_weight_kg,
               b.name as business_name
        FROM route_stops rs
        JOIN orders o ON o.id = rs.order_id
        JOIN businesses b ON b.id = rs.business_id
        WHERE rs.route_plan_id = ?
        ORDER BY rs.stop_sequence ASC
      `).all(rt.id) as Array<Record<string, unknown>>;

      if (user.role === 'business_owner') {
        const participates = stops.some((s) => s.business_id === user.businessId);
        if (!participates) return null;
      }

      const safeStops = stops.map((s) => {
        const canSeeCustomer =
          user.role === 'admin' ||
          user.role === 'delivery_manager' ||
          user.role === 'delivery_rider' ||
          s.business_id === user.businessId;
        return {
          ...s,
          customer_name: canSeeCustomer ? s.customer_name : 'Partner Drop',
          customer_phone: canSeeCustomer ? s.customer_phone : null,
          address: canSeeCustomer || s.stop_type === 'pickup' ? s.address : `${s.locality} Delivery Stop`,
        };
      });

      const events = db.prepare(`
        SELECT de.id, de.order_id, o.order_code, de.event_type, de.notes, de.lat, de.lng, de.created_at
        FROM delivery_events de
        LEFT JOIN orders o ON o.id = de.order_id
        WHERE de.route_plan_id = ?
        ORDER BY de.created_at DESC
        LIMIT 12
      `).all(rt.id);

      return { ...rt, stops: safeStops, delivery_events: events };
    })
    .filter(Boolean);

  const vehicles = db.prepare("SELECT * FROM vehicles WHERE status = 'active'").all();
  const riders = db.prepare(`
    SELECT r.*, v.id as assigned_vehicle_id, v.label as assigned_vehicle_label,
           v.registration_no as assigned_vehicle_reg, v.fuel_type as assigned_vehicle_fuel,
           v.max_weight_kg as assigned_vehicle_max_weight_kg, v.max_volume_l as assigned_vehicle_max_volume_l,
           v.fuel_consumption_per_km as assigned_vehicle_consumption_per_km,
           v.emission_factor_kg_per_unit as assigned_vehicle_emission_factor
    FROM riders r
    LEFT JOIN vehicles v ON v.assigned_rider_id = r.id
    WHERE r.verification_status = 'verified'
    ORDER BY r.full_name ASC
  `).all();
  const approvedPools = db.prepare(`
    SELECT pg.* FROM pooling_groups pg
    WHERE pg.status IN ('approved', 'awaiting_approvals')
    ORDER BY pg.created_at DESC
  `).all();

  res.json({ routes: filtered, vehicles, riders, approvedPools });
});

const optimiseSchema = z.object({
  poolingGroupId: z.string().min(1),
  vehicleId: z.string().min(1),
  maxDurationMin: z.number().min(30).max(240).optional(),
  savePlan: z.boolean().optional(),
});

apiRouter.post('/routes/optimise', requireAuth, requireRole('delivery_manager', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const parsed = optimiseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a pooling group and vehicle to optimise.' });
    return;
  }

  const { poolingGroupId, vehicleId, maxDurationMin = 120, savePlan = true } = parsed.data;
  const pg = db.prepare('SELECT * FROM pooling_groups WHERE id = ?').get(poolingGroupId) as
    | { id: string; group_code: string; status: string }
    | undefined;
  if (!pg) {
    res.status(404).json({ error: 'Pooling group not found.' });
    return;
  }

  const orderRows = db.prepare('SELECT order_id FROM pooling_group_orders WHERE pooling_group_id = ?').all(poolingGroupId) as Array<{ order_id: string }>;
  const orders = getOrdersForLogistics(orderRows.map((r) => r.order_id));
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as VehicleSpec | undefined;
  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const config = getSustainabilityConfig();
  const opt = optimiseRoutePlan(orders, vehicle, config, maxDurationMin);
  const cost = calculateCostAllocations(orders, opt.totalDistanceKm, vehicle, config);
  const impact = calculateImpactMetrics(orders, opt.totalDistanceKm, vehicle, config);

  let routePlanId: string | null = null;
  let routeCode: string | null = null;

  if (savePlan && opt.isFeasible) {
    const existingRoute = db.prepare('SELECT id, route_code FROM route_plans WHERE pooling_group_id = ?').get(poolingGroupId) as
      | { id: string; route_code: string }
      | undefined;

    const now = new Date().toISOString();
    routePlanId = existingRoute?.id || crypto.randomUUID();
    const count = (db.prepare('SELECT COUNT(*) as c FROM route_plans').get() as { c: number }).c;
    routeCode = existingRoute?.route_code || `RTE-THN-${100 + count}`;

    const tx = db.transaction(() => {
      if (existingRoute) {
        db.prepare('DELETE FROM route_stops WHERE route_plan_id = ?').run(existingRoute.id);
        db.prepare(`
          UPDATE route_plans
          SET vehicle_id = ?, is_feasible = 1, infeasibility_reason = NULL, suggested_alternative = NULL,
              total_distance_km = ?, baseline_distance_km = ?, estimated_duration_min = ?, max_duration_min = ?,
              total_weight_kg = ?, total_volume_l = ?, updated_at = ?
          WHERE id = ?
        `).run(
          vehicle.id, opt.totalDistanceKm, impact.baselineDistanceKm, opt.estimatedDurationMin, maxDurationMin,
          opt.totalWeightKg, opt.totalVolumeL, now, existingRoute.id
        );
      } else {
        db.prepare(`
          INSERT INTO route_plans (
            id, route_code, pooling_group_id, vehicle_id, rider_id, algorithm_used,
            is_feasible, total_distance_km, baseline_distance_km, estimated_duration_min,
            max_duration_min, total_weight_kg, total_volume_l, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, 'nearest_neighbour_2opt_heuristic', 1, ?, ?, ?, ?, ?, ?, 'planned', ?, ?)
        `).run(
          routePlanId, routeCode, poolingGroupId, vehicle.id,
          opt.totalDistanceKm, impact.baselineDistanceKm, opt.estimatedDurationMin,
          maxDurationMin, opt.totalWeightKg, opt.totalVolumeL, now, now
        );
      }

      for (const s of opt.stops) {
        db.prepare(`
          INSERT INTO route_stops (
            id, route_plan_id, stop_sequence, stop_type, order_id, business_id,
            address, locality, lat, lng, window_start, window_end,
            estimated_arrival_min, leg_distance_km, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
        `).run(
          crypto.randomUUID(), routePlanId, s.stopSequence, s.stopType, s.orderId, s.businessId,
          s.address, s.locality, s.lat, s.lng, s.windowStart, s.windowEnd,
          s.estimatedArrivalMin, s.legDistanceKm, now, now
        );
      }

      db.prepare(`
        UPDATE pooling_groups
        SET proposed_vehicle_id = ?, shared_distance_km = ?, baseline_distance_km = ?,
            distance_saved_km = ?, estimated_duration_min = ?, total_shared_cost_inr = ?,
            baseline_total_cost_inr = ?, estimated_savings_inr = ?,
            status = CASE WHEN status = 'approved' THEN 'optimised' ELSE status END,
            updated_at = ?
        WHERE id = ?
      `).run(
        vehicle.id, opt.totalDistanceKm, impact.baselineDistanceKm, impact.distanceSavedKm,
        opt.estimatedDurationMin, cost.totalSharedCostInr, cost.baselineTotalCostInr,
        round2(cost.baselineTotalCostInr - cost.totalSharedCostInr), now, poolingGroupId
      );

      db.prepare('DELETE FROM cost_allocations WHERE pooling_group_id = ?').run(poolingGroupId);
      for (const share of cost.shares) {
        db.prepare(`
          INSERT INTO cost_allocations (
            id, pooling_group_id, route_plan_id, business_id, stop_count,
            marginal_distance_km, minimum_charge_inr, allocated_cost_inr,
            individual_baseline_cost_inr, savings_inr, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(), poolingGroupId, routePlanId, share.businessId, share.stopCount,
          share.marginalDistanceKm, share.minimumChargeInr, share.allocatedCostInr,
          share.individualBaselineCostInr, share.savingsInr, now, now
        );
      }
    });
    tx();
    logAudit(user.id, user.role, 'ROUTE_OPTIMISED', 'route_plan', routePlanId, `Optimised ${routeCode} (${opt.totalDistanceKm} km)`);
  }

  res.json({
    routePlanId,
    routeCode,
    optimisation: opt,
    costAllocation: cost,
    impact,
  });
});

apiRouter.post('/routes/:id/assign', requireAuth, requireRole('delivery_manager', 'admin'), (req: AuthedRequest, res: Response) => {
  const assignSchema = z.object({ riderId: z.string().min(1) });
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a verified rider.' });
    return;
  }

  const route = db.prepare(`
    SELECT rp.*, pg.status as pool_status
    FROM route_plans rp
    JOIN pooling_groups pg ON pg.id = rp.pooling_group_id
    WHERE rp.id = ?
  `).get(req.params.id) as { id: string; route_code: string; pooling_group_id: string; is_feasible: number; pool_status: string } | undefined;

  if (!route) {
    res.status(404).json({ error: 'Route plan not found.' });
    return;
  }
  if (!route.is_feasible) {
    res.status(400).json({ error: 'Cannot assign a rider to an infeasible route plan.' });
    return;
  }
  if (route.pool_status === 'awaiting_approvals') {
    res.status(400).json({ error: 'All participating businesses must approve the pooling proposal before rider dispatch.' });
    return;
  }

  const rider = db.prepare('SELECT id, full_name, verification_status FROM riders WHERE id = ?').get(parsed.data.riderId) as
    | { id: string; full_name: string; verification_status: string }
    | undefined;
  if (!rider || rider.verification_status !== 'verified') {
    res.status(400).json({ error: 'Only verified riders can be assigned to delivery routes.' });
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare("UPDATE route_plans SET rider_id = ?, status = 'assigned', updated_at = ? WHERE id = ?").run(rider.id, now, route.id);
    db.prepare("UPDATE pooling_groups SET status = 'dispatched', updated_at = ? WHERE id = ?").run(now, route.pooling_group_id);
    db.prepare(`
      UPDATE orders SET status = 'assigned', updated_at = ?
      WHERE id IN (SELECT DISTINCT order_id FROM route_stops WHERE route_plan_id = ?)
    `).run(now, route.id);
    db.prepare("UPDATE riders SET availability_status = 'on_route', updated_at = ? WHERE id = ?").run(now, rider.id);
  });
  tx();

  logAudit(req.user!.id, req.user!.role, 'RIDER_ASSIGNED', 'route_plan', route.id, `Assigned ${rider.full_name} to ${route.route_code}`);
  res.json({ success: true });
});

// ============================================================================
// RIDER MANAGEMENT, VEHICLES & DELIVERY COMPLETION
// ============================================================================

apiRouter.get('/riders', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const riders = db.prepare(`
    SELECT r.*, p.email, p.is_active
    FROM riders r
    JOIN profiles p ON p.id = r.user_id
    ORDER BY r.created_at DESC
  `).all();

  const vehicles = db.prepare(`
    SELECT v.*, r.full_name as assigned_rider_name
    FROM vehicles v
    LEFT JOIN riders r ON r.id = v.assigned_rider_id
    ORDER BY v.created_at DESC
  `).all();

  const assignedRoutes = db.prepare(`
    SELECT rp.*, pg.group_code, pg.title as pool_title, v.label as vehicle_label, v.registration_no,
           r.full_name as rider_name
    FROM route_plans rp
    JOIN pooling_groups pg ON pg.id = rp.pooling_group_id
    JOIN vehicles v ON v.id = rp.vehicle_id
    LEFT JOIN riders r ON r.id = rp.rider_id
    ${user.role === 'delivery_rider' && user.riderId ? 'WHERE rp.rider_id = ?' : ''}
    ORDER BY rp.created_at DESC
  `).all(...(user.role === 'delivery_rider' && user.riderId ? [user.riderId] : [])) as Array<Record<string, unknown>>;

  const routesWithStops = assignedRoutes.map((rt) => {
    const stops = db.prepare(`
      SELECT rs.*, o.order_code, o.customer_name, o.customer_phone, o.package_category, o.package_weight_kg,
             b.name as business_name
      FROM route_stops rs
      JOIN orders o ON o.id = rs.order_id
      JOIN businesses b ON b.id = rs.business_id
      WHERE rs.route_plan_id = ?
      ORDER BY rs.stop_sequence ASC
    `).all(rt.id);
    return { ...rt, stops };
  });

  res.json({ riders, vehicles, assignedRoutes: routesWithStops });
});

apiRouter.patch('/riders/:id/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({ status: z.enum(['verified', 'rejected', 'pending']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  db.prepare('UPDATE riders SET verification_status = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.status,
    new Date().toISOString(),
    req.params.id
  );
  logAudit(req.user!.id, req.user!.role, 'RIDER_VERIFICATION', 'rider', req.params.id, `Rider marked ${parsed.data.status}`);
  res.json({ success: true });
});

const vehicleSchema = z.object({
  registrationNo: z.string().min(4).max(30),
  vehicleType: z.enum(['electric_three_wheeler', 'two_wheeler', 'mini_van', 'cargo_e_bike']),
  label: z.string().min(3).max(100),
  maxWeightKg: z.number().positive().max(2000),
  maxVolumeL: z.number().positive().max(5000),
  fuelType: z.enum(['electric', 'petrol', 'cng', 'diesel']),
  fuelConsumptionPerKm: z.number().positive().max(2),
  emissionFactorKgPerUnit: z.number().positive().max(10),
  costPerKmInr: z.number().positive().max(100),
  baseDispatchCostInr: z.number().min(0).max(1000),
  assignedRiderId: z.string().nullable().optional(),
});

apiRouter.post('/vehicles', requireAuth, requireRole('admin', 'delivery_manager'), (req: AuthedRequest, res: Response) => {
  const parsed = vehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vehicle fields.' });
    return;
  }
  const d = parsed.data;
  const dup = db.prepare('SELECT id FROM vehicles WHERE registration_no = ?').get(d.registrationNo.toUpperCase());
  if (dup) {
    res.status(409).json({ error: 'A vehicle with this registration number already exists.' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO vehicles (
      id, registration_no, vehicle_type, label, max_weight_kg, max_volume_l,
      fuel_type, fuel_consumption_per_km, emission_factor_kg_per_unit,
      cost_per_km_inr, base_dispatch_cost_inr, assigned_rider_id, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    id, d.registrationNo.toUpperCase(), d.vehicleType, d.label, d.maxWeightKg, d.maxVolumeL,
    d.fuelType, d.fuelConsumptionPerKm, d.emissionFactorKgPerUnit,
    d.costPerKmInr, d.baseDispatchCostInr, d.assignedRiderId || null, now, now
  );
  logAudit(req.user!.id, req.user!.role, 'VEHICLE_CREATED', 'vehicle', id, `Added vehicle ${d.registrationNo}`);
  res.status(201).json({ id });
});

apiRouter.post('/rider/stops/:stopId/event', requireAuth, requireRole('delivery_rider', 'delivery_manager', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const eventSchema = z.object({
    eventType: z.enum(['picked_up', 'delivered', 'failed']),
    notes: z.string().max(240).optional(),
  });
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid delivery event.' });
    return;
  }

  const stop = db.prepare(`
    SELECT rs.*, rp.rider_id, rp.pooling_group_id, rp.vehicle_id, rp.total_distance_km, rp.route_code
    FROM route_stops rs
    JOIN route_plans rp ON rp.id = rs.route_plan_id
    WHERE rs.id = ?
  `).get(req.params.stopId) as
    | {
        id: string;
        route_plan_id: string;
        stop_type: string;
        order_id: string;
        rider_id: string | null;
        pooling_group_id: string;
        vehicle_id: string;
        total_distance_km: number;
        route_code: string;
        lat: number;
        lng: number;
      }
    | undefined;

  if (!stop) {
    res.status(404).json({ error: 'Route stop not found.' });
    return;
  }
  if (user.role === 'delivery_rider' && stop.rider_id !== user.riderId) {
    res.status(403).json({ error: 'You are not assigned to this route.' });
    return;
  }

  const { eventType, notes } = parsed.data;
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const stopStatus = eventType === 'failed' ? 'failed' : 'completed';
    db.prepare('UPDATE route_stops SET status = ?, notes = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(
      stopStatus, notes || null, now, now, stop.id
    );

    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(eventType, now, stop.order_id);

    db.prepare(`
      INSERT INTO delivery_events (id, order_id, route_plan_id, rider_id, event_type, notes, lat, lng, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), stop.order_id, stop.route_plan_id, stop.rider_id, eventType, notes || null, stop.lat, stop.lng, now);

    // Ensure route plan is marked in_progress when first stop starts
    db.prepare(`
      UPDATE route_plans
      SET status = CASE WHEN status IN ('planned', 'assigned') THEN 'in_progress' ELSE status END,
          started_at = COALESCE(started_at, ?),
          updated_at = ?
      WHERE id = ?
    `).run(now, now, stop.route_plan_id);

    // Check if all stops on this route are now completed or failed
    const remainingStops = (db.prepare(`
      SELECT COUNT(*) as c FROM route_stops WHERE route_plan_id = ? AND status = 'pending'
    `).get(stop.route_plan_id) as { c: number }).c;

    if (remainingStops === 0) {
      db.prepare("UPDATE route_plans SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?").run(
        now, now, stop.route_plan_id
      );
      db.prepare("UPDATE pooling_groups SET status = 'completed', updated_at = ? WHERE id = ?").run(
        now, stop.pooling_group_id
      );
      if (stop.rider_id) {
        db.prepare("UPDATE riders SET availability_status = 'available', updated_at = ? WHERE id = ?").run(now, stop.rider_id);
      }

      // Record actual_completed sustainability impact if not already recorded for this route
      const existingActual = db.prepare(
        "SELECT id FROM impact_records WHERE route_plan_id = ? AND record_type = 'actual_completed'"
      ).get(stop.route_plan_id);

      if (!existingActual) {
        const orderIds = (
          db.prepare('SELECT DISTINCT order_id FROM route_stops WHERE route_plan_id = ?').all(stop.route_plan_id) as Array<{ order_id: string }>
        ).map((r) => r.order_id);
        const orders = getOrdersForLogistics(orderIds);
        const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(stop.vehicle_id) as VehicleSpec;
        const config = getSustainabilityConfig();
        const impact = calculateImpactMetrics(orders, stop.total_distance_km, vehicle, config);

        db.prepare(`
          INSERT INTO impact_records (
            id, pooling_group_id, route_plan_id, record_type,
            baseline_distance_km, shared_distance_km, distance_saved_km,
            fuel_saved_litres, co2_avoided_kg, fuel_assumption_l_per_km, emission_factor_kg_per_l,
            data_source, assumptions_summary, recorded_at, created_at
          ) VALUES (?, ?, ?, 'actual_completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(), stop.pooling_group_id, stop.route_plan_id,
          impact.baselineDistanceKm, impact.sharedDistanceKm, impact.distanceSavedKm,
          impact.fuelSavedLitres, impact.co2AvoidedKg,
          config.solo_petrol_l_per_km, config.petrol_co2_kg_per_l,
          `Completed route ${stop.route_code}`, impact.assumptionsSummary, now, now
        );
      }
    }
  });
  tx();

  logAudit(user.id, user.role, `STOP_${eventType.toUpperCase()}`, 'route_stop', stop.id, `Stop ${stop.id} marked ${eventType}`);
  res.json({ success: true });
});

// ============================================================================
// SUSTAINABILITY ANALYTICS & REPORTS
// ============================================================================

apiRouter.get('/sustainability', requireAuth, (_req: AuthedRequest, res: Response) => {
  const config = getSustainabilityConfig();
  const actualRecords = db.prepare("SELECT * FROM impact_records WHERE record_type = 'actual_completed' ORDER BY recorded_at DESC").all() as Array<Record<string, unknown>>;
  const estimatedRecords = db.prepare("SELECT * FROM impact_records WHERE record_type = 'estimated' ORDER BY recorded_at DESC").all() as Array<Record<string, unknown>>;

  const sumImpact = (rows: Array<Record<string, unknown>>) => ({
    count: rows.length,
    baselineDistanceKm: round2(rows.reduce((s, r) => s + Number(r.baseline_distance_km), 0)),
    sharedDistanceKm: round2(rows.reduce((s, r) => s + Number(r.shared_distance_km), 0)),
    distanceSavedKm: round2(rows.reduce((s, r) => s + Number(r.distance_saved_km), 0)),
    fuelSavedLitres: round2(rows.reduce((s, r) => s + Number(r.fuel_saved_litres), 0)),
    co2AvoidedKg: round2(rows.reduce((s, r) => s + Number(r.co2_avoided_kg), 0)),
  });

  const completedRoutes = db.prepare("SELECT COUNT(*) as c FROM route_plans WHERE status = 'completed'").get() as { c: number };
  const participatingBusinesses = db.prepare("SELECT COUNT(*) as c FROM businesses WHERE verification_status = 'verified'").get() as { c: number };

  const monthlyPerformance = db.prepare(`
    SELECT
      substr(recorded_at, 1, 7) as month,
      record_type,
      ROUND(SUM(baseline_distance_km), 2) as baseline_km,
      ROUND(SUM(shared_distance_km), 2) as shared_km,
      ROUND(SUM(distance_saved_km), 2) as saved_km,
      ROUND(SUM(co2_avoided_kg), 3) as co2_kg
    FROM impact_records
    GROUP BY substr(recorded_at, 1, 7), record_type
    ORDER BY month ASC
  `).all();

  res.json({
    config,
    actualSummary: sumImpact(actualRecords),
    estimatedSummary: sumImpact(estimatedRecords),
    actualRecords,
    estimatedRecords,
    completedSharedDeliveries: completedRoutes.c,
    participatingBusinesses: participatingBusinesses.c,
    monthlyPerformance,
    dataSources: [
      'CEA India CO2 Baseline Database v19 (Grid emission factor: 0.71 kg CO2/kWh)',
      'MoEFCC / ARAI Indian Two Wheeler Petrol Emission Factor (2.31 kg CO2/L, 0.028 L/km)',
      'Thane West Road Network Tortuosity Factor (1.28x Haversine street adjustment)',
    ],
  });
});

apiRouter.put('/sustainability/config', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    solo_petrol_l_per_km: z.number().positive().max(0.5),
    petrol_co2_kg_per_l: z.number().positive().max(5),
    electric_kwh_per_km: z.number().positive().max(1),
    india_grid_co2_kg_per_kwh: z.number().positive().max(3),
    cng_kg_per_km: z.number().positive().max(0.5),
    cng_co2_kg_per_kg: z.number().positive().max(5),
    road_tortuosity_factor: z.number().min(1).max(2),
    urban_speed_kmph: z.number().min(8).max(60),
    minimum_share_charge_inr: z.number().min(0).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sustainability parameters.' });
    return;
  }
  const d = parsed.data;
  db.prepare(`
    UPDATE sustainability_config
    SET solo_petrol_l_per_km = ?, petrol_co2_kg_per_l = ?, electric_kwh_per_km = ?,
        india_grid_co2_kg_per_kwh = ?, cng_kg_per_km = ?, cng_co2_kg_per_kg = ?,
        road_tortuosity_factor = ?, urban_speed_kmph = ?, minimum_share_charge_inr = ?, updated_at = ?
    WHERE id = 'default'
  `).run(
    d.solo_petrol_l_per_km, d.petrol_co2_kg_per_l, d.electric_kwh_per_km,
    d.india_grid_co2_kg_per_kwh, d.cng_kg_per_km, d.cng_co2_kg_per_kg,
    d.road_tortuosity_factor, d.urban_speed_kmph, d.minimum_share_charge_inr, new Date().toISOString()
  );
  logAudit(req.user!.id, req.user!.role, 'SUSTAINABILITY_CONFIG_UPDATED', 'sustainability_config', 'default', 'Updated emission and routing assumptions');
  res.json({ config: getSustainabilityConfig() });
});

apiRouter.get('/reports/summary', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const isBiz = user.role === 'business_owner';
  const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : '';
  const monthFilter = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : null;

  const bizWhere = isBiz && user.businessId ? 'WHERE b.id = ?' : '';
  const bizParams = isBiz && user.businessId ? [user.businessId] : [];

  const orderMonthClause = monthFilter ? 'AND substr(o.created_at, 1, 7) = ?' : '';
  const caMonthClause = monthFilter ? 'AND substr(ca.created_at, 1, 7) = ?' : '';
  const rteMonthClause = monthFilter ? 'WHERE substr(rp.created_at, 1, 7) = ?' : '';
  const impMonthClause = monthFilter ? 'WHERE substr(recorded_at, 1, 7) = ?' : '';

  const monthParam = monthFilter ? [monthFilter] : [];

  const businessReport = db.prepare(`
    SELECT
      b.id, b.name, b.category, b.locality,
      COALESCE(ord.total_orders, 0) as total_orders,
      COALESCE(ord.delivered_orders, 0) as delivered_orders,
      COALESCE(costs.pool_count, 0) as pool_count,
      COALESCE(costs.total_stops, 0) as total_stops,
      COALESCE(costs.total_marginal_km, 0) as total_marginal_km,
      COALESCE(costs.total_shared_cost_inr, 0) as total_shared_cost_inr,
      COALESCE(costs.total_baseline_cost_inr, 0) as total_baseline_cost_inr,
      COALESCE(costs.total_savings_inr, 0) as total_savings_inr
    FROM businesses b
    LEFT JOIN (
      SELECT
        o.business_id,
        COUNT(*) as total_orders,
        SUM(CASE WHEN o.status = 'delivered' THEN 1 ELSE 0 END) as delivered_orders
      FROM orders o
      WHERE 1=1 ${orderMonthClause}
      GROUP BY o.business_id
    ) ord ON ord.business_id = b.id
    LEFT JOIN (
      SELECT
        ca.business_id,
        COUNT(*) as pool_count,
        COALESCE(SUM(ca.stop_count), 0) as total_stops,
        ROUND(COALESCE(SUM(ca.marginal_distance_km), 0), 2) as total_marginal_km,
        ROUND(COALESCE(SUM(ca.allocated_cost_inr), 0), 2) as total_shared_cost_inr,
        ROUND(COALESCE(SUM(ca.individual_baseline_cost_inr), 0), 2) as total_baseline_cost_inr,
        ROUND(COALESCE(SUM(ca.savings_inr), 0), 2) as total_savings_inr
      FROM cost_allocations ca
      WHERE 1=1 ${caMonthClause}
      GROUP BY ca.business_id
    ) costs ON costs.business_id = b.id
    ${bizWhere}
    ORDER BY total_shared_cost_inr DESC, total_orders DESC
  `).all(...monthParam, ...monthParam, ...bizParams);

  const expenseLineItems = db.prepare(`
    SELECT
      ca.id,
      substr(ca.created_at, 1, 7) as month,
      pg.group_code,
      pg.title as pool_title,
      pg.status as pool_status,
      b.id as business_id,
      b.name as business_name,
      ca.stop_count,
      ca.marginal_distance_km,
      ca.minimum_charge_inr,
      ca.allocated_cost_inr,
      ca.individual_baseline_cost_inr,
      ca.savings_inr,
      ca.created_at
    FROM cost_allocations ca
    JOIN pooling_groups pg ON pg.id = ca.pooling_group_id
    JOIN businesses b ON b.id = ca.business_id
    WHERE 1=1
      ${isBiz && user.businessId ? 'AND ca.business_id = ?' : ''}
      ${monthFilter ? 'AND substr(ca.created_at, 1, 7) = ?' : ''}
    ORDER BY ca.created_at DESC, b.name ASC
  `).all(...bizParams, ...monthParam);

  const routePerformanceReport = db.prepare(`
    SELECT
      rp.route_code, pg.group_code, pg.title, v.label as vehicle_label,
      r.full_name as rider_name, rp.status, rp.baseline_distance_km,
      rp.total_distance_km as shared_distance_km,
      ROUND(rp.baseline_distance_km - rp.total_distance_km, 2) as distance_saved_km,
      rp.estimated_duration_min, rp.total_weight_kg, rp.created_at
    FROM route_plans rp
    JOIN pooling_groups pg ON pg.id = rp.pooling_group_id
    JOIN vehicles v ON v.id = rp.vehicle_id
    LEFT JOIN riders r ON r.id = rp.rider_id
    ${rteMonthClause}
    ORDER BY rp.created_at DESC
  `).all(...monthParam);

  const sustainabilityReport = db.prepare(`
    SELECT * FROM impact_records
    ${impMonthClause}
    ORDER BY recorded_at DESC
  `).all(...monthParam) as Array<Record<string, unknown>>;

  const sumImpact = (rows: Array<Record<string, unknown>>) => ({
    count: rows.length,
    baselineDistanceKm: round2(rows.reduce((s, r) => s + Number(r.baseline_distance_km), 0)),
    sharedDistanceKm: round2(rows.reduce((s, r) => s + Number(r.shared_distance_km), 0)),
    distanceSavedKm: round2(rows.reduce((s, r) => s + Number(r.distance_saved_km), 0)),
    fuelSavedLitres: round2(rows.reduce((s, r) => s + Number(r.fuel_saved_litres), 0)),
    co2AvoidedKg: round2(rows.reduce((s, r) => s + Number(r.co2_avoided_kg), 0)),
  });

  const availableMonthsRows = db.prepare(`
    SELECT DISTINCT month FROM (
      SELECT substr(created_at, 1, 7) as month FROM orders
      UNION
      SELECT substr(created_at, 1, 7) as month FROM cost_allocations
      UNION
      SELECT substr(recorded_at, 1, 7) as month FROM impact_records
    )
    WHERE month IS NOT NULL
    ORDER BY month DESC
  `).all() as Array<{ month: string }>;

  res.json({
    generatedAt: new Date().toISOString(),
    selectedMonth: monthFilter || 'all',
    availableMonths: availableMonthsRows.map((r) => r.month),
    businessReport,
    expenseLineItems,
    routePerformanceReport,
    sustainabilityReport,
    sustainabilitySummary: {
      actual: sumImpact(sustainabilityReport.filter((r) => r.record_type === 'actual_completed')),
      estimated: sumImpact(sustainabilityReport.filter((r) => r.record_type === 'estimated')),
    },
    sustainabilityConfig: getSustainabilityConfig(),
    dataSources: [
      'CEA India CO2 Baseline Database v19 (Grid emission factor: 0.71 kg CO2/kWh)',
      'MoEFCC / ARAI Indian Two Wheeler Petrol Emission Factor (2.31 kg CO2/L, 0.028 L/km)',
      'Thane West Road Network Tortuosity Factor (1.28x Haversine street adjustment)',
    ],
  });
});

// ============================================================================
// ADMIN GOVERNANCE
// ============================================================================

apiRouter.get('/admin/overview', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const users = db.prepare(`
    SELECT id, email, full_name, phone, role, is_active, created_at
    FROM profiles ORDER BY created_at DESC
  `).all();
  const businesses = db.prepare(`
    SELECT b.*, p.full_name as owner_name, p.email as owner_email
    FROM businesses b JOIN profiles p ON p.id = b.owner_id
    ORDER BY b.created_at DESC
  `).all();
  const riders = db.prepare(`
    SELECT r.*, p.email FROM riders r JOIN profiles p ON p.id = r.user_id ORDER BY r.created_at DESC
  `).all();
  const vehicles = db.prepare(`
    SELECT v.*, r.full_name as assigned_rider_name FROM vehicles v LEFT JOIN riders r ON r.id = v.assigned_rider_id
  `).all();
  const auditLogs = db.prepare(`
    SELECT a.*, p.full_name as actor_name FROM audit_logs a LEFT JOIN profiles p ON p.id = a.actor_id
    ORDER BY a.created_at DESC LIMIT 50
  `).all();

  res.json({ users, businesses, riders, vehicles, auditLogs });
});

apiRouter.patch('/admin/users/:id/toggle', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
    return;
  }
  const target = db.prepare('SELECT id, is_active, email FROM profiles WHERE id = ?').get(req.params.id) as
    | { id: string; is_active: number; email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const next = target.is_active ? 0 : 1;
  db.prepare('UPDATE profiles SET is_active = ?, updated_at = ? WHERE id = ?').run(next, new Date().toISOString(), target.id);
  logAudit(req.user!.id, 'admin', next ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', 'profile', target.id, target.email);
  res.json({ is_active: next });
});
