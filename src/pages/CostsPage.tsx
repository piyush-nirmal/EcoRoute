import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface CostAllocationGroup {
  id: string;
  group_code: string;
  title: string;
  vehicle_label: string;
  shared_distance_km: number;
  baseline_distance_km: number;
  total_shared_cost_inr: number;
  baseline_total_cost_inr: number;
  estimated_savings_inr: number;
  reconciledSum: number;
  shares: Array<{
    id: string;
    business_id: string;
    business_name: string;
    business_locality: string;
    stop_count: number;
    marginal_distance_km: number;
    minimum_charge_inr: number;
    allocated_cost_inr: number;
    individual_baseline_cost_inr: number;
    savings_inr: number;
  }>;
}

export function CostsPage() {
  const { token } = useAuth();
  const [allocations, setAllocations] = useState<CostAllocationGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiRequest<{ allocations: CostAllocationGroup[] }>('/api/cost-allocations', { token })
      .then((res) => setAllocations(res.allocations))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load bill breakdown.'))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <AppShell
      title="Bill Split"
      subtitle="Fair bill formula: ₹45 base fee + share of extra distance added by each shop"
    >
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 body-5 text-red-700">{error}</div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : allocations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="title-2 text-slate-900">No shared bills recorded yet</p>
        </div>
      ) : (
        <div className="space-y-6">
          {allocations.map((grp) => (
            <article key={grp.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono caption-3 text-[#0D9488]">{grp.group_code} · {grp.vehicle_label}</p>
                  <h3 className="title-1 text-slate-900 mt-1">{grp.title}</h3>
                  <p className="caption-2 text-slate-500 tabular-nums mt-1">
                    Shared trip: {grp.shared_distance_km} km (vs {grp.baseline_distance_km} km if every shop went alone)
                  </p>
                </div>
                <div className="text-right">
                  <p className="caption-5 text-slate-500">Total shared trip bill</p>
                  <p className="heading-5 text-slate-900 tabular-nums">₹{grp.total_shared_cost_inr.toFixed(2)}</p>
                  <p className="caption-4 text-[#14532D] tabular-nums">
                    Total saved by group: ₹{grp.estimated_savings_inr.toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3 px-4 caption-3 text-slate-600">Shop</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Stops</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Extra km added</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Base fee</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Your final bill</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Cost if sent alone</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {grp.shares.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          <p className="body-4 text-slate-900">{s.business_name}</p>
                          <p className="caption-5 text-slate-500">{s.business_locality}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{s.stop_count}</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">+{s.marginal_distance_km.toFixed(2)} km</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">₹{s.minimum_charge_inr.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono body-4 text-slate-900 tabular-nums">₹{s.allocated_cost_inr.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 text-slate-600 tabular-nums">₹{s.individual_baseline_cost_inr.toFixed(2)}</td>
                        <td className={`py-3 px-4 text-right font-mono body-4 tabular-nums ${s.savings_inr >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
                          ₹{s.savings_inr.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200">
                      <td colSpan={4} className="py-3 px-4 caption-3 text-slate-700">
                        Total collected (matches trip bill to the paisa)
                      </td>
                      <td className="py-3 px-4 text-right font-mono body-4 text-slate-900 tabular-nums">
                        ₹{grp.reconciledSum.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono caption-2 text-slate-600 tabular-nums">
                        ₹{grp.baseline_total_cost_inr.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono body-4 text-[#14532D] tabular-nums">
                        ₹{grp.estimated_savings_inr.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
