import React, { useEffect, useState } from 'react';
import { DownloadSimple, FilePdf } from '@phosphor-icons/react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  exportSustainabilityImpactCsv,
  exportSustainabilityImpactPdf,
} from '../lib/reportExports';

interface SustainabilityPayload {
  config: {
    solo_petrol_l_per_km: number;
    petrol_co2_kg_per_l: number;
    electric_kwh_per_km: number;
    india_grid_co2_kg_per_kwh: number;
    cng_kg_per_km: number;
    cng_co2_kg_per_kg: number;
    road_tortuosity_factor: number;
    urban_speed_kmph: number;
    minimum_share_charge_inr: number;
  };
  actualSummary: {
    count: number;
    baselineDistanceKm: number;
    sharedDistanceKm: number;
    distanceSavedKm: number;
    fuelSavedLitres: number;
    co2AvoidedKg: number;
  };
  estimatedSummary: {
    count: number;
    baselineDistanceKm: number;
    sharedDistanceKm: number;
    distanceSavedKm: number;
    fuelSavedLitres: number;
    co2AvoidedKg: number;
  };
  actualRecords: Array<{
    id: string;
    record_type?: string;
    data_source: string;
    baseline_distance_km: number;
    shared_distance_km: number;
    distance_saved_km: number;
    fuel_saved_litres: number;
    co2_avoided_kg: number;
    assumptions_summary: string;
    recorded_at: string;
  }>;
  estimatedRecords: Array<{
    id: string;
    record_type?: string;
    data_source: string;
    baseline_distance_km: number;
    shared_distance_km: number;
    distance_saved_km: number;
    fuel_saved_litres: number;
    co2_avoided_kg: number;
    assumptions_summary: string;
    recorded_at: string;
  }>;
  completedSharedDeliveries: number;
  participatingBusinesses: number;
  monthlyPerformance: Array<{
    month: string;
    record_type: string;
    baseline_km: number;
    shared_km: number;
    saved_km: number;
    co2_kg: number;
  }>;
  dataSources: string[];
}

export function AnalyticsPage() {
  const { token, user } = useAuth();
  const [data, setData] = useState<SustainabilityPayload | null>(null);
  const [configForm, setConfigForm] = useState<SustainabilityPayload['config'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    if (!token) return;
    setLoading(true);
    apiRequest<SustainabilityPayload>('/api/sustainability', { token })
      .then((res) => {
        setData(res);
        setConfigForm(res.config);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load sustainability analytics.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [token]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !configForm) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/sustainability/config', {
        method: 'PUT',
        token,
        body: {
          solo_petrol_l_per_km: Number(configForm.solo_petrol_l_per_km),
          petrol_co2_kg_per_l: Number(configForm.petrol_co2_kg_per_l),
          electric_kwh_per_km: Number(configForm.electric_kwh_per_km),
          india_grid_co2_kg_per_kwh: Number(configForm.india_grid_co2_kg_per_kwh),
          cng_kg_per_km: Number(configForm.cng_kg_per_km),
          cng_co2_kg_per_kg: Number(configForm.cng_co2_kg_per_kg),
          road_tortuosity_factor: Number(configForm.road_tortuosity_factor),
          urban_speed_kmph: Number(configForm.urban_speed_kmph),
          minimum_share_charge_inr: Number(configForm.minimum_share_charge_inr),
        },
      });
      setNotice('Updated sustainability model assumptions.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assumptions.');
    } finally {
      setSaving(false);
    }
  };

  const chartData = data
    ? [
        {
          category: 'Finished Trips (Real Savings)',
          soloBaselineKm: data.actualSummary.baselineDistanceKm,
          sharedRouteKm: data.actualSummary.sharedDistanceKm,
        },
        {
          category: 'Upcoming Shared Trips (Estimate)',
          soloBaselineKm: data.estimatedSummary.baselineDistanceKm,
          sharedRouteKm: data.estimatedSummary.sharedDistanceKm,
        },
      ]
    : [];

  const combinedRecords = data
    ? [
        ...data.actualRecords.map((r) => ({ ...r, record_type: r.record_type || 'actual_completed' })),
        ...data.estimatedRecords.map((r) => ({ ...r, record_type: r.record_type || 'estimated' })),
      ]
    : [];

  return (
    <AppShell
      title="Fuel & CO2 Saved"
      subtitle="Clear fuel and pollution savings — finished trips separated from upcoming estimates"
      actions={
        data && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exportSustainabilityImpactCsv('all', combinedRecords, data.dataSources);
                setNotice('Downloaded fuel & CO2 CSV.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <DownloadSimple size={15} />
              <span>Download CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportSustainabilityImpactPdf(
                  'all',
                  new Date().toISOString(),
                  { actual: data.actualSummary, estimated: data.estimatedSummary },
                  combinedRecords,
                  data.dataSources
                );
                setNotice('Downloaded sustainability impact PDF.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer"
            >
              <FilePdf size={15} />
              <span>Download PDF</span>
            </button>
          </div>
        )
      }
    >
      {notice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 body-5 text-[#14532D]">{notice}</div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 body-5 text-red-700">{error}</div>
      )}

      {loading || !data ? (
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <div className="space-y-6">
          {/* Actual vs Estimated Comparison */}
          <section className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-6">
              <p className="caption-3 text-[#14532D]">Finished Trips — Real Savings ({data.completedSharedDeliveries})</p>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="caption-5 text-slate-500">Km if alone</p>
                  <p className="body-1 text-slate-900 tabular-nums mt-0.5">{data.actualSummary.baselineDistanceKm} km</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">Shared km</p>
                  <p className="body-1 text-slate-900 tabular-nums mt-0.5">{data.actualSummary.sharedDistanceKm} km</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">Fuel saved</p>
                  <p className="body-1 text-[#14532D] tabular-nums mt-0.5">{data.actualSummary.fuelSavedLitres} L</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">CO2 saved</p>
                  <p className="body-1 text-[#0D9488] tabular-nums mt-0.5">{data.actualSummary.co2AvoidedKg} kg</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              <p className="caption-3 text-[#0D9488]">Upcoming Shared Trips — Estimate ({data.estimatedSummary.count} waiting)</p>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="caption-5 text-slate-500">Km if alone</p>
                  <p className="body-1 text-slate-900 tabular-nums mt-0.5">{data.estimatedSummary.baselineDistanceKm} km</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">Shared km</p>
                  <p className="body-1 text-slate-900 tabular-nums mt-0.5">{data.estimatedSummary.sharedDistanceKm} km</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">Km saved</p>
                  <p className="body-1 text-[#14532D] tabular-nums mt-0.5">{data.estimatedSummary.distanceSavedKm} km</p>
                </div>
                <div>
                  <p className="caption-5 text-slate-500">Est. CO2 saved</p>
                  <p className="body-1 text-[#0D9488] tabular-nums mt-0.5">{data.estimatedSummary.co2AvoidedKg} kg</p>
                </div>
              </div>
            </div>
          </section>

          {/* Chart */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="title-2 text-slate-900">Distance Driven Alone vs Shared Van</h2>
            <p className="caption-2 text-slate-500 mt-1">
              Includes a {data.config.road_tortuosity_factor}x Thane street-turn allowance across {data.participatingBusinesses} local shops
            </p>
            <div className="h-72 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} unit=" km" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="soloBaselineKm" name="Going alone (km)" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="sharedRouteKm" name="Shared trip (km)" fill="#14532D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* How Savings Are Calculated & Sources */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="title-2 text-slate-900">How We Calculate Savings (Sources)</h2>
              <p className="caption-2 text-slate-600 mt-1">
                Fuel and CO2 numbers are calculated cleanly from recorded trip kilometres using standard India emission factors.
              </p>
              <ul className="mt-4 space-y-2 list-disc list-inside body-6 text-slate-700">
                {data.dataSources.map((src) => (
                  <li key={src}>{src}</li>
                ))}
              </ul>
              <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 gap-3 caption-2 text-slate-600 font-mono">
                <div>Bike petrol: {data.config.solo_petrol_l_per_km} L/km</div>
                <div>Petrol CO2: {data.config.petrol_co2_kg_per_l} kg/L</div>
                <div>EV power: {data.config.electric_kwh_per_km} kWh/km</div>
                <div>India grid CO2: {data.config.india_grid_co2_kg_per_kwh} kg/kWh</div>
              </div>
            </div>

            {user?.role === 'admin' && configForm ? (
              <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="title-2 text-slate-900">Formula Settings (Admin)</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">Bike petrol (L/km)</label>
                    <input type="number" step="0.001" value={configForm.solo_petrol_l_per_km} onChange={(e) => setConfigForm({ ...configForm, solo_petrol_l_per_km: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">Petrol CO2 (kg/L)</label>
                    <input type="number" step="0.01" value={configForm.petrol_co2_kg_per_l} onChange={(e) => setConfigForm({ ...configForm, petrol_co2_kg_per_l: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">EV battery (kWh/km)</label>
                    <input type="number" step="0.001" value={configForm.electric_kwh_per_km} onChange={(e) => setConfigForm({ ...configForm, electric_kwh_per_km: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">Grid CO2 (kg/kWh)</label>
                    <input type="number" step="0.01" value={configForm.india_grid_co2_kg_per_kwh} onChange={(e) => setConfigForm({ ...configForm, india_grid_co2_kg_per_kwh: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">Street turn factor</label>
                    <input type="number" step="0.01" value={configForm.road_tortuosity_factor} onChange={(e) => setConfigForm({ ...configForm, road_tortuosity_factor: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                  <div>
                    <label className="block caption-5 text-slate-600 mb-1">Minimum shop fee (₹)</label>
                    <input type="number" step="1" value={configForm.minimum_share_charge_inr} onChange={(e) => setConfigForm({ ...configForm, minimum_share_charge_inr: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 body-6 font-mono" />
                  </div>
                </div>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#14532D] text-white button-sm cursor-pointer">
                  {saving ? 'Saving...' : 'Save formula settings'}
                </button>
              </form>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <h2 className="title-2 text-slate-900">Saved Trip Records</h2>
                <div className="mt-3 divide-y divide-slate-200">
                  {[...data.actualRecords, ...data.estimatedRecords].slice(0, 5).map((rec) => (
                    <div key={rec.id} className="py-3 first:pt-0">
                      <p className="body-5 text-slate-900">{rec.data_source}</p>
                      <p className="caption-5 text-slate-600 tabular-nums">
                        Saved {rec.distance_saved_km} km · {rec.fuel_saved_litres} L fuel · {rec.co2_avoided_kg} kg CO2
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
