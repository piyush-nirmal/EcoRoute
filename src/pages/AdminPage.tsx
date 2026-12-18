import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatRoleLabel, formatStatusLabel } from '../lib/formatters';
import type { BusinessRecord, RiderRecord } from '../types/ecoroute';

interface AdminOverview {
  users: Array<{
    id: string;
    email: string;
    full_name: string;
    phone: string;
    role: string;
    is_active: number;
    created_at: string;
  }>;
  businesses: BusinessRecord[];
  riders: RiderRecord[];
  auditLogs: Array<{
    id: string;
    actor_name: string | null;
    actor_role: string;
    action: string;
    entity_type: string;
    details: string;
    created_at: string;
  }>;
}

export function AdminPage() {
  const { token } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'verifications' | 'users' | 'logs'>('verifications');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<AdminOverview>('/api/admin/overview', { token })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load admin overview.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const verifyBusiness = async (id: string, status: 'verified' | 'rejected') => {
    if (!token) return;
    await apiRequest(`/api/businesses/${id}/verify`, { method: 'PATCH', token, body: { status } });
    setNotice(`Business marked ${status}.`);
    load();
  };

  const verifyRider = async (id: string, status: 'verified' | 'rejected') => {
    if (!token) return;
    await apiRequest(`/api/riders/${id}/verify`, { method: 'PATCH', token, body: { status } });
    setNotice(`Rider marked ${status}.`);
    load();
  };

  const toggleUser = async (id: string) => {
    if (!token) return;
    try {
      await apiRequest(`/api/admin/users/${id}/toggle`, { method: 'PATCH', token });
      setNotice('Updated user account status.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot toggle user.');
    }
  };

  return (
    <AppShell
      title="Admin Controls"
      subtitle="Approve local shops & drivers, manage logins, and view activity history"
    >
      {notice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 body-5 text-[#14532D]">{notice}</div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 body-5 text-red-700">{error}</div>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('verifications')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'verifications' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Approve Shops & Drivers
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Logins ({data?.users.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'logs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Activity History
        </button>
      </div>

      {loading || !data ? (
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          {tab === 'verifications' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h2 className="title-2 text-slate-900">Local Shops</h2>
                </div>
                <div className="divide-y divide-slate-200">
                  {data.businesses.map((b) => (
                    <div key={b.id} className="px-6 py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="body-4 text-slate-900">{b.name}</p>
                        <p className="caption-5 text-slate-500">{b.category} · {b.locality} · {formatStatusLabel(b.verification_status)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {b.verification_status !== 'verified' && (
                          <button type="button" onClick={() => verifyBusiness(b.id, 'verified')} className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white button-xsm cursor-pointer whitespace-nowrap shrink-0">
                            Approve
                          </button>
                        )}
                        {b.verification_status !== 'rejected' && (
                          <button type="button" onClick={() => verifyBusiness(b.id, 'rejected')} className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 button-xsm cursor-pointer whitespace-nowrap shrink-0">
                            Decline
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h2 className="title-2 text-slate-900">Drivers</h2>
                </div>
                <div className="divide-y divide-slate-200">
                  {data.riders.map((r) => (
                    <div key={r.id} className="px-6 py-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="body-4 text-slate-900">{r.full_name}</p>
                        <p className="caption-5 text-slate-500">{r.home_locality} · {r.license_no} · {formatStatusLabel(r.verification_status)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {r.verification_status !== 'verified' && (
                          <button type="button" onClick={() => verifyRider(r.id, 'verified')} className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white button-xsm cursor-pointer whitespace-nowrap shrink-0">
                            Approve
                          </button>
                        )}
                        {r.verification_status !== 'rejected' && (
                          <button type="button" onClick={() => verifyRider(r.id, 'rejected')} className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 button-xsm cursor-pointer whitespace-nowrap shrink-0">
                            Decline
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === 'users' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3 px-4 caption-3 text-slate-600">Name & Email</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Role</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Phone</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Status</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4">
                          <p className="body-4 text-slate-900">{u.full_name}</p>
                          <p className="caption-5 text-slate-500 font-mono">{u.email}</p>
                        </td>
                        <td className="py-3 px-4 caption-2 text-slate-700">{formatRoleLabel(u.role)}</td>
                        <td className="py-3 px-4 font-mono caption-2 text-slate-600">{u.phone}</td>
                        <td className="py-3 px-4 caption-3">
                          <span className={u.is_active ? 'text-[#14532D]' : 'text-red-700'}>
                            {u.is_active ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => toggleUser(u.id)}
                              className="caption-3 text-slate-700 underline underline-offset-2 cursor-pointer"
                            >
                              {u.is_active ? 'Pause' : 'Turn on'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'logs' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="divide-y divide-slate-200">
                {data.auditLogs.map((log) => (
                  <div key={log.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="body-5 text-slate-900">{log.details}</p>
                      <p className="caption-5 text-slate-500">
                        {formatStatusLabel(log.action)} · {log.actor_name || formatRoleLabel(log.actor_role)}
                      </p>
                    </div>
                    <span className="font-mono caption-5 text-slate-500 tabular-nums">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
