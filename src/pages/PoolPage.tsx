import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitMerge } from '@phosphor-icons/react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCategoryLabel } from '../lib/formatters';
import type { CandidatePoolGroup, VehicleRecord } from '../types/ecoroute';

interface PoolOrderItem {
  id: string;
  order_code: string;
  business_id: string;
  business_name: string;
  business_category: string;
  package_category: string;
  package_weight_kg: number;
  package_volume_l: number;
  priority: string;
  window_start: string;
  window_end: string;
  locality: string;
  pickup_address: string;
  is_own_business: boolean;
  customer_name: string;
  order_value_inr: number | null;
  delivery_address: string;
}

export function PoolPage() {
  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [eligibleOrders, setEligibleOrders] = useState<PoolOrderItem[]>([]);
  const [candidateGroups, setCandidateGroups] = useState<CandidatePoolGroup[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  const [loading, setLoading] = useState(true);
  const [proposing, setProposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPool = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<{
      eligibleOrders: PoolOrderItem[];
      candidateGroups: CandidatePoolGroup[];
      vehicles: VehicleRecord[];
    }>('/api/pool', { token })
      .then((res) => {
        setEligibleOrders(res.eligibleOrders);
        setCandidateGroups(res.candidateGroups);
        setVehicles(res.vehicles);
        if (!selectedVehicleId && res.vehicles.length > 0) {
          const ev = res.vehicles.find((v) => v.fuel_type === 'electric') || res.vehicles[0];
          setSelectedVehicleId(ev.id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load orders ready to combine.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPool();
  }, [token]);

  const toggleOrder = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submitProposal = async (title: string, orderIds: string[], vehicleId: string) => {
    if (!token) return;
    setProposing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ id: string; groupCode: string }>('/api/pool/propose', {
        method: 'POST',
        token,
        body: { title, orderIds, vehicleId },
      });
      setNotice(`Sent shared trip ${res.groupCode} to shops. Each shop can now check its price and tap Approve.`);
      setSelectedIds([]);
      setCustomTitle('');
      loadPool();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send shared trip proposal.');
    } finally {
      setProposing(false);
    }
  };

  const canPropose = user?.role === 'delivery_manager' || user?.role === 'admin';

  return (
    <AppShell
      title="Combine Orders"
      subtitle="Group nearby orders onto one vehicle while keeping each shop's customer info private"
      actions={
        <button
          type="button"
          onClick={() => navigate('/approvals')}
          className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-sm cursor-pointer whitespace-nowrap shrink-0"
        >
          Go to Shop Approvals
        </button>
      }
    >
      {notice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 body-5 text-[#14532D]">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 body-5 text-red-700">
          {error}
        </div>
      )}

      {/* Suggested Shared Trips */}
      <section className="mb-8">
        <div className="mb-4">
          <h2 className="title-1 text-slate-900">Suggested Shared Trips</h2>
          <p className="caption-2 text-slate-500">
            Matched automatically by area, delivery time, and parcel weight
          </p>
        </div>

        {loading ? (
          <div className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : candidateGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <GitMerge size={26} className="mx-auto text-slate-400 mb-2" />
            <p className="title-3 text-slate-900">No shared trips suggested right now</p>
            <p className="caption-2 text-slate-500 mt-1">
              Add orders from at least two approved shops going out around the same time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {candidateGroups.map((grp) => (
              <article key={grp.candidateKey} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between">
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="caption-3 text-[#0D9488]">{grp.localityCluster}</p>
                    <p className="caption-3 text-slate-600 tabular-nums">{grp.compatibilityScore}% good fit</p>
                  </div>
                  <h3 className="title-2 text-slate-900 mt-1">{grp.title}</h3>
                  <p className="caption-2 text-slate-600 mt-1">
                    {grp.businesses.map((b) => `${b.name} (${b.orderCount})`).join(' · ')}
                  </p>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50/60">
                  <div>
                    <p className="caption-5 text-slate-500">Orders / Weight</p>
                    <p className="body-5 text-slate-900 tabular-nums">{grp.totalOrders} · {grp.totalWeightKg} kg</p>
                  </div>
                  <div>
                    <p className="caption-5 text-slate-500">Shared vs Alone</p>
                    <p className="body-5 text-slate-900 tabular-nums">{grp.sharedDistanceKm} / {grp.baselineDistanceKm} km</p>
                  </div>
                  <div>
                    <p className="caption-5 text-slate-500">Total trip bill</p>
                    <p className="body-5 text-slate-900 tabular-nums">₹{grp.totalSharedCostInr.toFixed(0)}</p>
                  </div>
                  <div>
                    <p className="caption-5 text-slate-500">Money saved</p>
                    <p className={`body-5 tabular-nums font-medium ${grp.estimatedSavingsInr >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
                      ₹{grp.estimatedSavingsInr.toFixed(0)}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-3">
                  <span className="caption-5 text-slate-600 truncate">
                    {grp.recommendedVehicleLabel} · {grp.estimatedDurationMin} min
                  </span>
                  {canPropose ? (
                    <button
                      type="button"
                      disabled={proposing}
                      onClick={() => submitProposal(grp.title, grp.orderIds, grp.recommendedVehicleId)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] disabled:opacity-60 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {proposing ? 'Sending...' : 'Send to Shops for OK'}
                    </button>
                  ) : (
                    <span className="caption-5 text-slate-500">Trip Manager sends to shops</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Orders Ready to Share + Custom Trip Builder */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="title-2 text-slate-900">Orders waiting to share ({eligibleOrders.length})</h2>
            <p className="caption-5 text-slate-500">
              {user?.role === 'business_owner'
                ? "Other shops' orders hide customer names, phones, and bill prices."
                : 'Pick orders from 2 or more shops to make your own shared trip.'}
            </p>
          </div>

          {canPropose && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Trip name (optional)..."
                className="px-3 py-2 rounded-lg border border-slate-200 body-6 w-48"
              />
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} ({v.max_weight_kg} kg)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={proposing || selectedIds.length < 2 || !selectedVehicleId}
                onClick={() =>
                  submitProposal(
                    customTitle.trim() || `Shared Trip (${selectedIds.length} orders)`,
                    selectedIds,
                    selectedVehicleId
                  )
                }
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] disabled:opacity-50 button-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                Combine selected ({selectedIds.length})
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {canPropose && <th className="py-3 px-4 w-10" />}
                <th className="py-3 px-4 caption-3 text-slate-600">Order</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Shop & Customer</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Drop Area</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Item Type</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Deliver By</th>
                <th className="py-3 px-4 caption-3 text-slate-600 text-right">Weight / Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {eligibleOrders.length === 0 ? (
                <tr>
                  <td colSpan={canPropose ? 7 : 6} className="py-10 px-4 text-center body-6 text-slate-500">
                    No orders waiting to be combined right now.
                  </td>
                </tr>
              ) : (
                eligibleOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    {canPropose && (
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(o.id)}
                          onChange={() => toggleOrder(o.id)}
                          aria-label={`Select order ${o.order_code}`}
                          className="h-4 w-4 accent-[#14532D]"
                        />
                      </td>
                    )}
                    <td className="py-3 px-4 font-mono body-5 text-slate-900 tabular-nums">{o.order_code}</td>
                    <td className="py-3 px-4">
                      <p className="body-5 text-slate-900">{o.business_name}</p>
                      <p className="caption-5 text-slate-500">{o.customer_name}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="body-5 text-slate-900">{o.locality}</p>
                      <p className="caption-5 text-slate-500 truncate max-w-xs">{o.delivery_address}</p>
                    </td>
                    <td className="py-3 px-4 caption-2 text-slate-700">{formatCategoryLabel(o.package_category)}</td>
                    <td className="py-3 px-4 font-mono caption-2 text-slate-700 tabular-nums whitespace-nowrap">
                      {o.window_start} – {o.window_end}
                    </td>
                    <td className="py-3 px-4 text-right font-mono caption-2 text-slate-700 tabular-nums whitespace-nowrap">
                      {o.package_weight_kg.toFixed(1)} kg · {o.package_volume_l.toFixed(0)} L
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
