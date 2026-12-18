import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db.ts';

export type UserRole = 'business_owner' | 'delivery_manager' | 'delivery_rider' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  businessId?: string | null;
  riderId?: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function signSessionToken(payload: AuthUser): string {
  const exp = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
  const data = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      fullName: parsed.fullName,
      role: parsed.role,
      businessId: parsed.businessId ?? null,
      riderId: parsed.riderId ?? null,
    };
  } catch {
    return null;
  }
}

export function resolveUserContext(userId: string): AuthUser | null {
  const profile = db.prepare(`
    SELECT id, email, full_name, role, is_active FROM profiles WHERE id = ?
  `).get(userId) as { id: string; email: string; full_name: string; role: UserRole; is_active: number } | undefined;

  if (!profile || !profile.is_active) return null;

  let businessId: string | null = null;
  let riderId: string | null = null;

  if (profile.role === 'business_owner') {
    const biz = db.prepare('SELECT id FROM businesses WHERE owner_id = ? LIMIT 1').get(profile.id) as { id: string } | undefined;
    businessId = biz?.id ?? null;
  } else if (profile.role === 'delivery_rider') {
    const rider = db.prepare('SELECT id FROM riders WHERE user_id = ? LIMIT 1').get(profile.id) as { id: string } | undefined;
    riderId = rider?.id ?? null;
  }

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    businessId,
    riderId,
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const freshUser = resolveUserContext(decoded.id);
  if (!freshUser) {
    res.status(401).json({ error: 'Account not active or not found.' });
    return;
  }
  req.user = freshUser;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: `Access denied. Required role: ${allowedRoles.join(' or ')}.` });
      return;
    }
    next();
  };
}
