import React, { useEffect, useState } from 'react';
import { MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCategoryLabel, formatStatusLabel } from '../lib/formatters';
import type { BusinessRecord, OrderRecord } from '../types/ecoroute';

const INITIAL_FORM = {
  businessId: '',
  customerName: '',
  customerPhone: '',
  deliveryAddress: '',
  locality: 'Naupada',
  packageCategory: 'groceries',
  packageWeightKg: 4.5,
  packageVolumeL: 16,
  orderValueInr: 950,
  priority: 'standard',
  windowStart: '10:00',
  windowEnd: '12:00',
  notes: '',
  eligibleForPool: true,
};

export function OrdersPage() {
  const { token, user } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [locality, setLocality] = useState('all');
  const [priority, setPriority] = useState('all');
  const [sort, setSort] = useState('newest');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadOrders = () => {
    if (!token) return;
    setLoading(true);
    const params = new URLSearchParams({
      search,
      status,
      locality,
      priority,
      sort,
      page: String(page),
      limit: '10',
    });
    apiRequest<{ orders: OrderRecord[]; total: number; page: number; totalPages: number }>(`/api/orders?${params.toString()}`, { token })
      .then((res) => {
        setOrders(res.orders);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to fetch orders.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, [token, search, status, locality, priority, sort, page]);

  useEffect(() => {
    if (!token || user?.role === 'delivery_rider') return;
    apiRequest<{ businesses: BusinessRecord[] }>('/api/businesses', { token })
      .then((res) => setBusinesses(res.businesses))
      .catch(() => {});
  }, [token, user?.role]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...INITIAL_FORM,
      businessId: user?.businessId || businesses[0]?.id || '',
    });
    setModalOpen(true);
  };

  const openEdit = (o: OrderRecord) => {
    setEditingId(o.id);
    setForm({
      businessId: o.business_id,
      customerName: o.customer_name,
      customerPhone: o.customer_phone || '',
      deliveryAddress: o.delivery_address,
      locality: o.locality,
      packageCategory: o.package_category,
      packageWeightKg: o.package_weight_kg,
      packageVolumeL: o.package_volume_l,
      orderValueInr: o.order_value_inr ?? 0,
      priority: o.priority,
      windowStart: o.window_start,
      windowEnd: o.window_end,
      notes: o.notes || '',
      eligibleForPool: o.status !== 'pending',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      if (editingId) {
        await apiRequest(`/api/orders/${editingId}`, {
          method: 'PUT',
          token,
          body: {
            ...form,
            packageWeightKg: Number(form.packageWeightKg),
            packageVolumeL: Number(form.packageVolumeL),
            orderValueInr: Number(form.orderValueInr),
          },
        });
        setNotice('Order updated and pinned on the map.');
      } else {
        const res = await apiRequest<{ orderCode: string }>('/api/orders', {
          method: 'POST',
          token,
          body: {
            ...form,
            packageWeightKg: Number(form.packageWeightKg),
            packageVolumeL: Number(form.packageVolumeL),
            orderValueInr: Number(form.orderValueInr),
          },
        });
        setNotice(`Added order ${res.orderCode} — it is now ready to share with nearby shops.`);
      }
      setModalOpen(false);
      loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (id: string, code: string) => {
    if (!token) return;
    setError(null);
    try {
      await apiRequest(`/api/orders/${id}/cancel`, { method: 'PATCH', token });
      setNotice(`Order ${code} cancelled.`);
      loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  };

  const canCreate = user?.role !== 'delivery_rider';

  return (
    <AppShell
      title="Shop Orders"
      subtitle="Add, search, and track deliveries across Thane West"
      actions={
        canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus size={16} weight="bold" />
            <span>Add order</span>
          </button>
        )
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

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search order ID, customer, or street..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 body-6"
          />
        </div>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
        >
          <option value="all">All statuses</option>
          <option value="eligible_pool">Ready to share</option>
          <option value="proposed">Waiting approval</option>
          <option value="approved">Approved</option>
          <option value="assigned">Driver assigned</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          value={locality}
          onChange={(e) => { setLocality(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
        >
          <option value="all">All Thane areas</option>
          <option value="Naupada">Naupada</option>
          <option value="Panch Pakhadi">Panch Pakhadi</option>
          <option value="Teen Hath Naka">Teen Hath Naka</option>
          <option value="Vartak Nagar">Vartak Nagar</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
        >
          <option value="newest">Newest first</option>
          <option value="window_asc">Earliest delivery time</option>
          <option value="weight_desc">Heaviest parcel</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="py-3 px-4 caption-3 text-slate-600">Order ID</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Shop & Customer</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Drop Area</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Deliver By</th>
                <th className="py-3 px-4 caption-3 text-slate-600 text-right">Weight / Size</th>
                <th className="py-3 px-4 caption-3 text-slate-600">Status</th>
                <th className="py-3 px-4 caption-3 text-slate-600 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="title-3 text-slate-900">No orders match these filters</p>
                    <p className="caption-2 text-slate-500 mt-1">Reset filters or add a new order to share a ride.</p>
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 align-top">
                      <p className="body-4 text-slate-900 font-mono tabular-nums">{o.order_code}</p>
                      <p className="caption-5 text-slate-500 capitalize">{o.priority}</p>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <p className="body-5 text-slate-900">{o.customer_name}</p>
                      <p className="caption-5 text-slate-500">
                        {o.business_name} · {formatCategoryLabel(o.package_category)}
                      </p>
                    </td>
                    <td className="py-3 px-4 align-top max-w-xs">
                      <p className="body-5 text-slate-900">{o.locality}</p>
                      <p className="caption-5 text-slate-500 truncate">{o.delivery_address}</p>
                    </td>
                    <td className="py-3 px-4 align-top font-mono caption-2 text-slate-700 tabular-nums whitespace-nowrap">
                      {o.window_start} – {o.window_end}
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono caption-2 text-slate-700 tabular-nums whitespace-nowrap">
                      {o.package_weight_kg.toFixed(1)} kg · {o.package_volume_l.toFixed(0)} L
                    </td>
                    <td className="py-3 px-4 align-top">
                      <span
                        className={`caption-3 ${
                          o.status === 'delivered'
                            ? 'text-[#14532D]'
                            : o.status === 'cancelled' || o.status === 'failed'
                            ? 'text-red-700'
                            : o.status === 'eligible_pool'
                            ? 'text-[#0D9488]'
                            : 'text-slate-700'
                        }`}
                      >
                        {formatStatusLabel(o.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap space-x-2">
                      {canCreate && !['delivered', 'cancelled'].includes(o.status) && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(o)}
                            className="caption-3 text-slate-700 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o.id, o.order_code)}
                            className="caption-3 text-red-700 hover:text-red-900 underline underline-offset-2 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between bg-slate-50">
          <p className="caption-5 text-slate-600 tabular-nums">
            Page {page} of {totalPages} ({total} total orders)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-50 button-xsm cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-50 button-xsm cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Order Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h2 className="title-1 text-slate-900">{editingId ? 'Edit order' : 'Add new delivery order'}</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {user?.role !== 'business_owner' && !editingId && (
                <div className="sm:col-span-2">
                  <label className="block caption-1 text-slate-700 mb-1">Shop</label>
                  <select
                    required
                    value={form.businessId}
                    onChange={(e) => setForm({ ...form, businessId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                  >
                    <option value="">Choose a shop</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.locality})</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block caption-1 text-slate-700 mb-1">Customer name</label>
                <input
                  type="text"
                  required
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Customer phone</label>
                <input
                  type="tel"
                  required
                  value={form.customerPhone}
                  onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                  placeholder="+91 98190 00000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block caption-1 text-slate-700 mb-1">Drop address (mapped automatically in Thane West)</label>
                <input
                  type="text"
                  required
                  value={form.deliveryAddress}
                  onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
                  placeholder="Flat 401, Building Name, Street"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                />
              </div>

              <div>
                <label className="block caption-1 text-slate-700 mb-1">Area</label>
                <select
                  value={form.locality}
                  onChange={(e) => setForm({ ...form, locality: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                >
                  <option value="Naupada">Naupada</option>
                  <option value="Panch Pakhadi">Panch Pakhadi</option>
                  <option value="Teen Hath Naka">Teen Hath Naka</option>
                  <option value="Vartak Nagar">Vartak Nagar</option>
                  <option value="Majiwada">Majiwada</option>
                </select>
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Item type</label>
                <select
                  value={form.packageCategory}
                  onChange={(e) => setForm({ ...form, packageCategory: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                >
                  <option value="groceries">Groceries</option>
                  <option value="fresh_bakery">Fresh bakery</option>
                  <option value="household">Household items</option>
                  <option value="pharmacy">Pharmacy</option>
                  <option value="stationery">Stationery</option>
                  <option value="fragile">Fragile items</option>
                </select>
              </div>

              <div>
                <label className="block caption-1 text-slate-700 mb-1">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={form.packageWeightKg}
                  onChange={(e) => setForm({ ...form, packageWeightKg: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Box size (litres)</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  required
                  value={form.packageVolumeL}
                  onChange={(e) => setForm({ ...form, packageVolumeL: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>

              <div>
                <label className="block caption-1 text-slate-700 mb-1">Bill value (₹)</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={form.orderValueInr}
                  onChange={(e) => setForm({ ...form, orderValueInr: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Speed</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
                >
                  <option value="standard">Standard</option>
                  <option value="express">Express</option>
                  <option value="scheduled">Scheduled</option>
                </select>
              </div>

              <div>
                <label className="block caption-1 text-slate-700 mb-1">Deliver from</label>
                <input
                  type="time"
                  required
                  value={form.windowStart}
                  onChange={(e) => setForm({ ...form, windowStart: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Deliver by</label>
                <input
                  type="time"
                  required
                  value={form.windowEnd}
                  onChange={(e) => setForm({ ...form, windowEnd: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="eligible-pool"
                  type="checkbox"
                  checked={form.eligibleForPool}
                  onChange={(e) => setForm({ ...form, eligibleForPool: e.target.checked })}
                  className="h-4 w-4 accent-[#14532D]"
                />
                <label htmlFor="eligible-pool" className="body-5 text-slate-700">
                  Include this order in shared trips so nearby shops split the delivery cost
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 button-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer"
              >
                {submitting ? 'Saving...' : editingId ? 'Save changes' : 'Add order'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
