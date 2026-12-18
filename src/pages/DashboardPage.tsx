import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight } from '@phosphor-icons/react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatRoleLabel } from '../lib/formatters';

interface DashboardData {
  metrics: {
    totalBusinesses: number;
    verifiedBusinesses: number;
    totalOrders: number;
    eligiblePoolOrders: number;
    activeSharedRoutes: number;
    completedDeliveries: number;
    pendingApprovalsCount: number;
    actualImpact: {
      distance_saved_km: number;
      fuel_saved_litres: number;
      co2_avoided_kg: number;
    };
    estimatedImpact: {
      distance_saved_km: number;
      fuel_saved_litres: number;
      co2_avoided_kg: number;
    };
    bizImpact: {
      total_savings_inr: number;
      total_allocated_inr: number;
      total_baseline_inr: number;
    } | null;
  };
  recentActivities: Array<{
    id: string;
    actor_role: string;
    action: string;
    entity_type: string;
    details: string;
    created_at: string;
  }>;
  ordersByLocality: Array<{ locality: string; count: number }>;
}

export function DashboardPage() {
  const { token, user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiRequest<DashboardData>('/api/dashboard', { token })
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load home summary.'))
      .finally(() => setLoading(false));
  }, [token]);

  const primaryAction =
    user?.role === 'business_owner'
      ? { to: '/orders', label: 'Add shop order' }
      : user?.role === 'delivery_manager' || user?.role === 'admin'
      ? { to: '/pool', label: 'Combine orders' }
      : { to: '/riders', label: 'Open my trips' };

  const quickSteps =
    user?.role === 'delivery_rider'
      ? [
          { step: 'Step 1', title: 'Check my stops', desc: 'Mark parcels picked up or delivered', to: '/riders' },
          { step: 'Step 2', title: 'Live Map & GPS', desc: 'Watch route playback & check battery', to: '/routes' },
          { step: 'Step 3', title: 'Fuel & CO2 saved', desc: 'See eco savings from shared trips', to: '/analytics' },
          { step: 'Step 4', title: 'Reports & PPT', desc: 'Download PDF report & slides', to: '/reports' },
        ]
      : [
          { step: 'Step 1', title: 'Add shop order', desc: 'Enter drop address & delivery time', to: '/orders' },
          { step: 'Step 2', title: 'Combine orders', desc: 'Group nearby orders onto one van', to: '/pool' },
          { step: 'Step 3', title: 'Approve bill split', desc: 'Shops say OK to their shared price', to: '/approvals' },
          { step: 'Step 4', title: 'Live Map & GPS', desc: 'Plan stops & inspect driver battery', to: '/routes' },
        ];

  return (
    <AppShell
      title="Home"
      subtitle="Simple daily summary of shared deliveries in Thane West"
      actions={
        <Link
          to={primaryAction.to}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm whitespace-nowrap shrink-0"
        >
          <span>{primaryAction.label}</span>
          <ArrowRight size={15} />
        </Link>
      }
    >
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 p-5 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-white border border-red-200 text-red-700 body-5">{error}</div>
      ) : data ? (
        <div className="space-y-6">
          {/* Guided 1-Click Workflow Strip */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <p className="caption-3 text-slate-700">Quick actions — follow step by step</p>
              <Link to="/reports" className="caption-3 text-[#14532D] hover:underline whitespace-nowrap shrink-0">
                Open Reports & PPT →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {quickSteps.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group p-3.5 rounded-xl border border-slate-200 bg-[#FAFAF8] hover:border-[#14532D] hover:bg-emerald-50/40 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="caption-5 text-[#0D9488] font-medium">{item.step}</p>
                    <p className="body-4 text-slate-900 mt-0.5">{item.title}</p>
                    <p className="caption-5 text-slate-500 mt-0.5">{item.desc}</p>
                  </div>
                  <ArrowRight
                    size={16}
                    className="text-slate-400 group-hover:text-[#14532D] shrink-0 mt-1 transition-colors"
                  />
                </Link>
              ))}
            </div>
          </section>

          {/* Unified 4-Stat Summary Row */}
          <section className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="caption-4 text-slate-500">
                {user?.role === 'business_owner' ? "Your shop's orders" : 'Total shop orders'}
              </p>
              <p className="heading-4 text-slate-900 tabular-nums mt-1.5">{data.metrics.totalOrders}</p>
              <p className="caption-5 text-slate-500 mt-1">
                {data.metrics.completedDeliveries} delivered · {data.metrics.verifiedBusinesses} approved shops
              </p>
            </div>

            <div className="p-5">
              <p className="caption-4 text-slate-500">Ready to share</p>
              <p className="heading-4 text-[#0D9488] tabular-nums mt-1.5">{data.metrics.eligiblePoolOrders}</p>
              <p className="caption-5 text-slate-500 mt-1">
                {data.metrics.pendingApprovalsCount} waiting for shop OK
              </p>
            </div>

            <div className="p-5">
              <p className="caption-4 text-slate-500">Shared trips</p>
              <p className="heading-4 text-[#14532D] tabular-nums mt-1.5">{data.metrics.activeSharedRoutes}</p>
              <p className="caption-5 text-slate-500 mt-1">
                {data.metrics.actualImpact.distance_saved_km.toFixed(2)} km saved on finished trips
              </p>
            </div>

            <div className="p-5">
              <p className="caption-4 text-slate-500">
                {data.metrics.bizImpact ? 'Money saved' : 'CO2 saved (real trips)'}
              </p>
              <p className="heading-4 text-[#14532D] tabular-nums mt-1.5">
                {data.metrics.bizImpact
                  ? `₹${data.metrics.bizImpact.total_savings_inr.toFixed(0)}`
                  : `${data.metrics.actualImpact.co2_avoided_kg.toFixed(2)} kg`}
              </p>
              <p className="caption-5 text-slate-500 mt-1">
                {data.metrics.bizImpact
                  ? `₹${data.metrics.bizImpact.total_allocated_inr.toFixed(0)} shared vs ₹${data.metrics.bizImpact.total_baseline_inr.toFixed(0)} alone`
                  : `${data.metrics.actualImpact.fuel_saved_litres.toFixed(2)} L fuel saved`}
              </p>
            </div>
          </section>

          {/* Chart & Activity Feed */}
          <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="title-2 text-slate-900">Orders by Thane West area</h2>
              <div className="h-64 mt-4">
                {data.ordersByLocality.length === 0 ? (
                  <div className="h-full flex items-center justify-center body-6 text-slate-500">
                    No area data recorded yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.ordersByLocality} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="locality" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#14532D" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="title-2 text-slate-900">Latest updates</h2>
              <div className="mt-4 divide-y divide-slate-200">
                {data.recentActivities.length === 0 ? (
                  <p className="py-6 body-6 text-slate-500">No recent updates yet.</p>
                ) : (
                  data.recentActivities.slice(0, 5).map((act) => (
                    <div key={act.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="body-5 text-slate-900">{act.details}</p>
                      <p className="caption-5 text-slate-500 mt-0.5 tabular-nums">
                        {formatRoleLabel(act.actor_role)} · {new Date(act.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
