import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatStatusLabel } from '../lib/formatters';
import type { BusinessRecord } from '../types/ecoroute';

export function BusinessesPage() {
  const { token, user } = useAuth();
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<BusinessRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<{ businesses: BusinessRecord[] }>('/api/businesses', { token })
      .then((res) => setBusinesses(res.businesses))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load businesses.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !token) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/businesses/${editing.id}`, {
        method: 'PUT',
        token,
        body: {
          name: editing.name,
          category: editing.category,
          address: editing.address,
          locality: editing.locality,
          pickupLat: Number(editing.pickup_lat),
          pickupLng: Number(editing.pickup_lng),
          contactPhone: editing.contact_phone || '+91 98201 00000',
          contactEmail: editing.contact_email || 'contact@demo.ecoroute.in',
          gstOrRegNo: editing.gst_or_reg_no || undefined,
        },
      });
      setNotice(`Saved storefront details for ${editing.name}.`);
      setEditing(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (id: string, status: 'verified' | 'rejected') => {
    if (!token) return;
    try {
      await apiRequest(`/api/businesses/${id}/verify`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      setNotice(`Verification status updated to ${status}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  return (
    <AppShell
      title="Local Shops"
      subtitle="Registered shops, pickup points, and approval status in Thane West"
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-white border border-slate-200 p-6 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {businesses.map((b) => (
            <article key={b.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <p className="caption-4 text-slate-500">
                  {b.category} · {b.locality} {b.is_demo ? '· Demo shop' : ''}
                </p>
                <h2 className="title-1 text-slate-900 mt-1">{b.name}</h2>
                <p className="body-6 text-slate-600 mt-2">{b.address}</p>

                <div className="mt-4 pt-4 border-t border-slate-200 space-y-1.5">
                  <p className="caption-2 text-slate-600 font-mono tabular-nums">
                    Map pin: {b.pickup_lat.toFixed(4)}, {b.pickup_lng.toFixed(4)}
                  </p>
                  {b.owner_name && (
                    <p className="caption-2 text-slate-600">Owner: {b.owner_name}</p>
                  )}
                  {b.contact_phone && (
                    <p className="caption-2 text-slate-600">Phone: {b.contact_phone}</p>
                  )}
                  <p className="caption-3 mt-2">
                    Status:{' '}
                    <span
                      className={
                        b.verification_status === 'verified'
                          ? 'text-[#14532D]'
                          : b.verification_status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }
                    >
                      {formatStatusLabel(b.verification_status)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap gap-2">
                {(b.is_own || user?.role === 'admin') && (
                  <button
                    type="button"
                    onClick={() => setEditing(b)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-xsm cursor-pointer"
                  >
                    Edit shop
                  </button>
                )}
                {user?.role === 'admin' && b.verification_status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => handleVerify(b.id, 'verified')}
                    className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer"
                  >
                    Approve shop
                  </button>
                )}
                {user?.role === 'admin' && b.verification_status === 'verified' && (
                  <button
                    type="button"
                    onClick={() => handleVerify(b.id, 'rejected')}
                    className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 button-xsm cursor-pointer"
                  >
                    Remove approval
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="title-1 text-slate-900">Edit shop profile</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block caption-1 text-slate-700 mb-1">Shop name</label>
                <input
                  type="text"
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Shop type</label>
                <select
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value as BusinessRecord['category'] })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                >
                  <option value="Grocery">Grocery</option>
                  <option value="Bakery">Bakery</option>
                  <option value="General Store">General Store</option>
                  <option value="Pharmacy">Pharmacy</option>
                  <option value="Stationery">Stationery</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Area</label>
                <select
                  value={editing.locality}
                  onChange={(e) => setEditing({ ...editing, locality: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                >
                  <option value="Naupada">Naupada</option>
                  <option value="Panch Pakhadi">Panch Pakhadi</option>
                  <option value="Teen Hath Naka">Teen Hath Naka</option>
                  <option value="Vartak Nagar">Vartak Nagar</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block caption-1 text-slate-700 mb-1">Shop address</label>
                <input
                  type="text"
                  required
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Map latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={editing.pickup_lat}
                  onChange={(e) => setEditing({ ...editing, pickup_lat: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Map longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={editing.pickup_lng}
                  onChange={(e) => setEditing({ ...editing, pickup_lng: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Phone</label>
                <input
                  type="tel"
                  required
                  value={editing.contact_phone || ''}
                  onChange={(e) => setEditing({ ...editing, contact_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={editing.contact_email || ''}
                  onChange={(e) => setEditing({ ...editing, contact_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 button-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
