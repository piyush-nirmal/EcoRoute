import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChartBar,
  CheckSquareOffset,
  Coins,
  FileText,
  Gauge,
  GitMerge,
  Leaf,
  List,
  MapTrifold,
  Package,
  ShieldCheck,
  Storefront,
  Truck,
  X,
} from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/ecoroute';

interface NavItem {
  to: string;
  label: string;
  group: 'Daily Work' | 'Money & Savings' | 'Shops & Admin';
  icon: React.ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'duotone' }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Home', group: 'Daily Work', icon: Gauge, roles: ['business_owner', 'delivery_manager', 'delivery_rider', 'admin'] },
  { to: '/orders', label: 'Shop Orders', group: 'Daily Work', icon: Package, roles: ['business_owner', 'delivery_manager', 'delivery_rider', 'admin'] },
  { to: '/pool', label: 'Combine Orders', group: 'Daily Work', icon: GitMerge, roles: ['business_owner', 'delivery_manager', 'admin'] },
  { to: '/routes', label: 'Live Map & Routes', group: 'Daily Work', icon: MapTrifold, roles: ['business_owner', 'delivery_manager', 'delivery_rider', 'admin'] },
  { to: '/riders', label: 'Drivers & Vehicles', group: 'Daily Work', icon: Truck, roles: ['delivery_manager', 'delivery_rider', 'admin'] },

  { to: '/approvals', label: 'Shop Approvals', group: 'Money & Savings', icon: CheckSquareOffset, roles: ['business_owner', 'delivery_manager', 'admin'] },
  { to: '/costs', label: 'Bill Split', group: 'Money & Savings', icon: Coins, roles: ['business_owner', 'delivery_manager', 'admin'] },
  { to: '/analytics', label: 'Fuel & CO2 Saved', group: 'Money & Savings', icon: Leaf, roles: ['business_owner', 'delivery_manager', 'admin'] },
  { to: '/reports', label: 'Reports & PPT', group: 'Money & Savings', icon: FileText, roles: ['business_owner', 'delivery_manager', 'admin'] },

  { to: '/businesses', label: 'Local Shops', group: 'Shops & Admin', icon: Storefront, roles: ['business_owner', 'delivery_manager', 'admin'] },
  { to: '/admin', label: 'Admin Controls', group: 'Shops & Admin', icon: ShieldCheck, roles: ['admin'] },
];

const NAV_GROUPS: Array<NavItem['group']> = ['Daily Work', 'Money & Savings', 'Shops & Admin'];

const ROLE_LABELS: Record<UserRole, string> = {
  business_owner: 'Shop Owner',
  delivery_manager: 'Trip Manager',
  delivery_rider: 'Driver',
  admin: 'Admin',
};

const DUMMY_ROLE_OPTIONS: Array<{ role: UserRole; label: string; defaultEmail: string }> = [
  { role: 'delivery_manager', label: 'Manager', defaultEmail: 'manager@demo.ecoroute.in' },
  { role: 'business_owner', label: 'Shop Owner', defaultEmail: 'greenbasket@demo.ecoroute.in' },
  { role: 'delivery_rider', label: 'Driver', defaultEmail: 'rohan.rider@demo.ecoroute.in' },
  { role: 'admin', label: 'Admin', defaultEmail: 'admin@demo.ecoroute.in' },
];

const DEMO_SHOPS = [
  { label: 'Green Basket Grocery', email: 'greenbasket@demo.ecoroute.in' },
  { label: 'FreshBake Bakery', email: 'freshbake@demo.ecoroute.in' },
  { label: 'DailyNeeds Store', email: 'dailyneeds@demo.ecoroute.in' },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, switchingRole, switchDemoRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) return null;

  const allowedItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  const handleRoleSwitch = async (nextRole: UserRole, email?: string) => {
    const updated = await switchDemoRole(nextRole, email);
    if (!updated) return;
    const currentNavItem = NAV_ITEMS.find((n) => n.to === location.pathname);
    if (currentNavItem && !currentNavItem.roles.includes(updated.role)) {
      navigate('/dashboard');
    }
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-4 border-b border-slate-200">
        <Link to="/" className="flex items-center gap-2.5 text-slate-900 whitespace-nowrap shrink-0">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#14532D] text-white">
            <ChartBar size={17} weight="bold" />
          </span>
          <span className="title-3 font-semibold text-slate-900">EcoRoute Mumbai</span>
        </Link>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((groupName) => {
          const items = allowedItems.filter((i) => i.group === groupName);
          if (items.length === 0) return null;
          return (
            <div key={groupName}>
              <p className="px-3 mb-1.5 caption-5 text-slate-400">{groupName}</p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg body-5 transition-colors duration-150 whitespace-nowrap ${
                        active
                          ? 'bg-[#14532D] text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon size={17} weight={active ? 'bold' : 'regular'} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Instant Demo Role Switcher */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
        <div>
          <p className="caption-5 text-slate-400">Viewing app as</p>
          <p className="body-5 text-slate-900 truncate mt-0.5">{user.fullName}</p>
          <p className="caption-5 text-[#0D9488] truncate">{ROLE_LABELS[user.role]}</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {DUMMY_ROLE_OPTIONS.map((opt) => {
            const active = user.role === opt.role;
            return (
              <button
                key={opt.role}
                type="button"
                disabled={switchingRole}
                onClick={() => handleRoleSwitch(opt.role, opt.defaultEmail)}
                className={`px-2.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#14532D] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {user.role === 'business_owner' && (
          <div>
            <label htmlFor="demo-shop-select" className="block caption-5 text-slate-500 mb-1">
              Switch shop
            </label>
            <select
              id="demo-shop-select"
              disabled={switchingRole}
              value={user.email}
              onChange={(e) => handleRoleSwitch('business_owner', e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white caption-4 text-slate-800"
            >
              {DEMO_SHOPS.map((shop) => (
                <option key={shop.email} value={shop.email}>
                  {shop.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-68 max-w-[85vw] h-full bg-white">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3.5 right-3.5 p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden inline-flex items-center justify-center h-9 w-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <List size={18} />
              </button>
              <div className="min-w-0">
                <h1 className="title-1 text-slate-900 truncate">{title}</h1>
                <p className="caption-5 text-slate-500 truncate">
                  {subtitle ? `${subtitle} · ` : ''}Viewing as {ROLE_LABELS[user.role]}
                </p>
              </div>
            </div>
            {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
