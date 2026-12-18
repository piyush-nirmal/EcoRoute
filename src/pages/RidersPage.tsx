import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatStatusLabel } from '../lib/formatters';
import type { RiderRecord, RoutePlanRecord, VehicleRecord } from '../types/ecoroute';

export function RidersPage() {
  const { token, user } = useAuth();
  const [riders, setRiders] = useState<RiderRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [assignedRoutes, setAssignedRoutes] = useState<RoutePlanRecord[]>([]);
  const [tab, setTab] = useState<'trips' | 'fleet'>('trips');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [vForm, setVForm] = useState({
    registrationNo: '',
    vehicleType: 'electric_three_wheeler',
    label: '',
    maxWeightKg: 300,
    maxVolumeL: 900,
    fuelType: 'electric',
    fuelConsumptionPerKm: 0.065,
    emissionFactorKgPerUnit: 0.71,
    costPerKmInr: 8.5,
    baseDispatchCostInr: 55,
  });

  const load = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<{
      riders: RiderRecord[];
      vehicles: VehicleRecord[];
      assignedRoutes: RoutePlanRecord[];
    }>('/api/riders', { token })
      .then((res) => {
        setRiders(res.riders);
        setVehicles(res.vehicles);
        setAssignedRoutes(res.assignedRoutes);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load rider data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const handleStopEvent = async (stopId: string, eventType: 'picked_up' | 'delivered' | 'failed') => {
    if (!token) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/rider/stops/${stopId}/event`, {
        method: 'POST',
        token,
        body: { eventType },
      });
      setNotice(`Stop status updated to ${eventType.replace('_', ' ')}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update delivery stop.');
    }
  };

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    try {
      await apiRequest('/api/vehicles', {
        method: 'POST',
        token,
        body: {
          ...vForm,
          maxWeightKg: Number(vForm.maxWeightKg),
          maxVolumeL: Number(vForm.maxVolumeL),
          fuelConsumptionPerKm: Number(vForm.fuelConsumptionPerKm),
          emissionFactorKgPerUnit: Number(vForm.emissionFactorKgPerUnit),
          costPerKmInr: Number(vForm.costPerKmInr),
          baseDispatchCostInr: Number(vForm.baseDispatchCostInr),
        },
      });
      setShowAddVehicle(false);
      setNotice('Added vehicle to fleet.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add vehicle.');
    }
  };

  const canManageFleet = user?.role === 'admin' || user?.role === 'delivery_manager';

  return (
    <AppShell
      title="Drivers & Vehicles"
      subtitle="Driver stop checklists, active drivers, and vehicle load limits"
      actions={
        canManageFleet && (
          <button
            type="button"
            onClick={() => setShowAddVehicle(true)}
            className="px-3.5 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            Add vehicle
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

      <div className="mb-6 inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('trips')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'trips' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Driver Checklist ({assignedRoutes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('fleet')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'fleet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Drivers & Vehicles ({riders.length + vehicles.length})
        </button>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : tab === 'trips' ? (
        <section className="space-y-6">
          {assignedRoutes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
              <p className="title-3 text-slate-900">No trips assigned right now</p>
              <p className="caption-2 text-slate-500 mt-1">
                Assign a driver on the Live Map & Routes page to see their stops here.
              </p>
            </div>
          ) : (
            assignedRoutes.map((rt) => (
              <article key={rt.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-mono caption-3 text-[#0D9488]">
                      {rt.route_code} · {formatStatusLabel(rt.status)}
                    </p>
                    <h2 className="title-2 text-slate-900 mt-0.5">{rt.pool_title}</h2>
                    <p className="caption-2 text-slate-500">
                      {rt.vehicle_label} · {rt.rider_name || 'No driver yet'}
                    </p>
                  </div>
                  <p className="font-mono body-4 text-slate-900 tabular-nums">
                    {rt.total_distance_km} km · {rt.estimated_duration_min} min
                  </p>
                </div>

                <div className="divide-y divide-slate-200">
                  {rt.stops.map((s) => (
                    <div
                      key={s.id}
                      className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="body-4 text-slate-900">
                          Stop {s.stop_sequence} · {s.stop_type === 'pickup' ? `Pick up from ${s.business_name}` : `Drop off to ${s.customer_name}`}
                        </p>
                        <p className="caption-2 text-slate-600">
                          {s.order_code} · {s.address} ({s.locality})
                        </p>
                        <p className="caption-5 text-slate-500 font-mono tabular-nums">
                          {s.window_start} – {s.window_end}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {s.status === 'pending' && s.stop_type === 'pickup' && (
                          <button
                            type="button"
                            onClick={() => handleStopEvent(s.id, 'picked_up')}
                            className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Mark picked up
                          </button>
                        )}
                        {s.status === 'pending' && s.stop_type === 'delivery' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStopEvent(s.id, 'delivered')}
                              className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Mark delivered
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStopEvent(s.id, 'failed')}
                              className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Could not deliver
                            </button>
                          </>
                        )}
                        {s.status !== 'pending' && (
                          <span className={`caption-3 ${s.status === 'completed' ? 'text-[#14532D]' : 'text-red-700'}`}>
                            {s.status === 'completed' ? 'Done' : 'Failed'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))
          )}
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="title-2 text-slate-900">Drivers</h2>
            </div>
            <div className="divide-y divide-slate-200">
              {riders.map((r) => (
                <div key={r.id} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="body-4 text-slate-900">{r.full_name}</p>
                    <p className="caption-5 text-slate-500">
                      {r.home_locality} · {r.phone} · {r.license_no}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`caption-3 ${r.verification_status === 'verified' ? 'text-[#14532D]' : 'text-amber-700'}`}>
                      {formatStatusLabel(r.verification_status)}
                    </p>
                    <p className="caption-5 text-slate-500">{formatStatusLabel(r.availability_status)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="title-2 text-slate-900">Vehicles</h2>
            </div>
            <div className="divide-y divide-slate-200">
              {vehicles.map((v) => (
                <div key={v.id} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="body-4 text-slate-900">{v.label}</p>
                    <p className="caption-5 text-slate-500 font-mono">
                      {v.registration_no} · {v.fuel_type} · ₹{v.cost_per_km_inr}/km
                    </p>
                  </div>
                  <div className="text-right font-mono caption-2 text-slate-700 tabular-nums">
                    <p>{v.max_weight_kg} kg</p>
                    <p className="caption-5 text-slate-500">{v.max_volume_l} L</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {showAddVehicle && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateVehicle} className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="title-1 text-slate-900">Add fleet vehicle</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Registration no</label>
                <input type="text" required value={vForm.registrationNo} onChange={(e) => setVForm({ ...vForm, registrationNo: e.target.value })} placeholder="MH-04-EV-9001" className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono" />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Vehicle label</label>
                <input type="text" required value={vForm.label} onChange={(e) => setVForm({ ...vForm, label: e.target.value })} placeholder="Mahindra Treo Zor" className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6" />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Type</label>
                <select value={vForm.vehicleType} onChange={(e) => setVForm({ ...vForm, vehicleType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white">
                  <option value="electric_three_wheeler">Electric three wheeler</option>
                  <option value="cargo_e_bike">Cargo e bike</option>
                  <option value="two_wheeler">Two wheeler</option>
                  <option value="mini_van">Mini van</option>
                </select>
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Fuel type</label>
                <select value={vForm.fuelType} onChange={(e) => setVForm({ ...vForm, fuelType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white">
                  <option value="electric">Electric</option>
                  <option value="cng">CNG</option>
                  <option value="petrol">Petrol</option>
                  <option value="diesel">Diesel</option>
                </select>
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Max weight (kg)</label>
                <input type="number" required value={vForm.maxWeightKg} onChange={(e) => setVForm({ ...vForm, maxWeightKg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono" />
              </div>
              <div>
                <label className="block caption-1 text-slate-700 mb-1">Max volume (L)</label>
                <input type="number" required value={vForm.maxVolumeL} onChange={(e) => setVForm({ ...vForm, maxVolumeL: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddVehicle(false)} className="px-4 py-2 rounded-lg border border-slate-200 button-sm cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white button-sm cursor-pointer">Save vehicle</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
