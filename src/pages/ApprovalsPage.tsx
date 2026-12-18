import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatStatusLabel } from '../lib/formatters';

interface ProposalApproval {
  id: string;
  business_id: string;
  business_name: string;
  business_locality: string;
  decision: 'pending' | 'approved' | 'rejected';
  allocated_cost_inr: number;
  baseline_cost_inr: number;
  savings_inr: number;
  comment: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
}

interface ProposalItem {
  id: string;
  group_code: string;
  title: string;
  locality_cluster: string;
  status: string;
  vehicle_label: string;
  total_orders: number;
  total_weight_kg: number;
  baseline_distance_km: number;
  shared_distance_km: number;
  total_shared_cost_inr: number;
  estimated_savings_inr: number;
  approvals: ProposalApproval[];
}

export function ApprovalsPage() {
  const { token, user } = useAuth();
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<{ proposals: ProposalItem[] }>('/api/approvals', { token })
      .then((res) => setProposals(res.proposals))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to fetch shop approvals.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const handleDecision = async (groupId: string, businessId: string, decision: 'approved' | 'rejected') => {
    if (!token) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/approvals/${groupId}/decide`, {
        method: 'POST',
        token,
        body: {
          businessId,
          decision,
          comment: comments[`${groupId}:${businessId}`] || undefined,
        },
      });
      setNotice(decision === 'approved' ? 'Shop approval saved.' : 'Shop declined this trip.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your response.');
    }
  };

  return (
    <AppShell
      title="Shop Approvals"
      subtitle="Each shop reviews its shared price and says OK before the driver leaves"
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

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : proposals.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="title-2 text-slate-900">No shared trips waiting for approval</p>
          <p className="caption-2 text-slate-500 mt-1">Shared trips created in Combine Orders show up here.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {proposals.map((p) => (
            <article key={p.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="caption-3 text-[#0D9488] font-mono">
                    {p.group_code} · {p.locality_cluster} · {formatStatusLabel(p.status)}
                  </p>
                  <h2 className="title-1 text-slate-900 mt-1">{p.title}</h2>
                  <p className="caption-2 text-slate-500 mt-1 tabular-nums">
                    {p.vehicle_label} · {p.total_orders} orders ({p.total_weight_kg} kg) · {p.shared_distance_km} km shared vs {p.baseline_distance_km} km alone
                  </p>
                </div>
                <div className="text-right">
                  <p className="caption-5 text-slate-500">Total shared bill</p>
                  <p className="title-1 text-slate-900 tabular-nums">₹{p.total_shared_cost_inr.toFixed(2)}</p>
                  <p className="caption-4 text-[#14532D] tabular-nums">
                    Saves ₹{p.estimated_savings_inr.toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-200">
                {p.approvals.map((a) => {
                  const canAct =
                    a.decision === 'pending' &&
                    (user?.role === 'admin' || (user?.role === 'business_owner' && user.businessId === a.business_id));

                  return (
                    <div
                      key={a.id}
                      className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div>
                        <p className="body-4 text-slate-900">
                          {a.business_name} · <span className="caption-5 text-slate-500">{a.business_locality}</span>
                        </p>
                        <p className="caption-2 text-slate-600 tabular-nums mt-0.5">
                          Your share ₹{a.allocated_cost_inr.toFixed(2)} vs ₹{a.baseline_cost_inr.toFixed(2)} alone ·{' '}
                          <span className={a.savings_inr >= 0 ? 'text-[#14532D] font-medium' : 'text-red-700 font-medium'}>
                            Saves ₹{a.savings_inr.toFixed(2)}
                          </span>
                        </p>
                        {a.decided_at && (
                          <p className="caption-5 text-slate-500 mt-0.5">
                            {formatStatusLabel(a.decision)} by {a.decided_by_name || 'Member'}
                            {a.comment ? ` · ${a.comment}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canAct ? (
                          <>
                            <input
                              type="text"
                              placeholder="Short note (optional)..."
                              value={comments[`${p.id}:${a.business_id}`] || ''}
                              onChange={(e) =>
                                setComments((prev) => ({ ...prev, [`${p.id}:${a.business_id}`]: e.target.value }))
                              }
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white body-6 w-44"
                            />
                            <button
                              type="button"
                              onClick={() => handleDecision(p.id, a.business_id, 'approved')}
                              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecision(p.id, a.business_id, 'rejected')}
                              className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span
                            className={`caption-3 ${
                              a.decision === 'approved'
                                ? 'text-[#14532D]'
                                : a.decision === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {a.decision === 'approved' ? 'Approved' : a.decision === 'rejected' ? 'Rejected' : 'Waiting OK'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
