import { useCallback, useEffect, useMemo, useState } from 'react';
import { BatteryCharging, Radio, SlidersHorizontal } from '@phosphor-icons/react';
import { AppShell } from '../components/AppShell';
import {
  buildRiderTargetFromRoster,
  buildRiderTargetFromRoute,
  RiderTelemetryDrawer,
  type RiderTelemetryTarget,
} from '../components/RiderTelemetryDrawer';
import { RouteMap, type LiveTelemetrySnapshot, type MapStopPoint } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatStatusLabel } from '../lib/formatters';
import type { RiderRecord, RoutePlanRecord, VehicleRecord } from '../types/ecoroute';

interface OptimiseResponse {
  routePlanId: string | null;
  routeCode: string | null;
  optimisation: {
    algorithmLabel: string;
    isFeasible: boolean;
    infeasibilityReason: string | null;
    suggestedAlternative: string | null;
    totalDistanceKm: number;
    estimatedDurationMin: number;
    maxDurationMin: number;
    totalWeightKg: number;
    totalVolumeL: number;
    stops: Array<{
      stopSequence: number;
      stopType: 'pickup' | 'delivery';
      businessName: string;
      locality: string;
      address: string;
      lat: number;
      lng: number;
      windowStart: string;
      windowEnd: string;
      estimatedArrivalMin: number;
      legDistanceKm: number;
      windowViolated: boolean;
    }>;
  };
}

export function RoutesPage() {
  const { token, user } = useAuth();
  const [routes, setRoutes] = useState<RoutePlanRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [riders, setRiders] = useState<RiderRecord[]>([]);
  const [approvedPools, setApprovedPools] = useState<Array<{ id: string; group_code: string; title: string; status: string }>>([]);

  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [showOptimiser, setShowOptimiser] = useState(false);
  const [poolId, setPoolId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [maxDuration, setMaxDuration] = useState(120);
  const [assignRiderId, setAssignRiderId] = useState('');

  const [previewResult, setPreviewResult] = useState<OptimiseResponse | null>(null);
  const [simulatedStopSeq, setSimulatedStopSeq] = useState<number | null>(null);
  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetrySnapshot | null>(null);
  const [telemetryTarget, setTelemetryTarget] = useState<RiderTelemetryTarget | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [togglePlaySignal, setTogglePlaySignal] = useState(0);
  const [centerVehicleSignal, setCenterVehicleSignal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    setLoading(true);
    apiRequest<{
      routes: RoutePlanRecord[];
      vehicles: VehicleRecord[];
      riders: RiderRecord[];
      approvedPools: Array<{ id: string; group_code: string; title: string; status: string }>;
    }>('/api/routes', { token })
      .then((res) => {
        setRoutes(res.routes);
        setVehicles(res.vehicles);
        setRiders(res.riders);
        setApprovedPools(res.approvedPools);
        if (!selectedRouteId && res.routes.length > 0) setSelectedRouteId(res.routes[0].id);
        if (!poolId && res.approvedPools.length > 0) setPoolId(res.approvedPools[0].id);
        if (!vehicleId && res.vehicles.length > 0) setVehicleId(res.vehicles[0].id);
        if (!assignRiderId && res.riders.length > 0) setAssignRiderId(res.riders[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load routes.'))
      .finally(() => setLoading(false));
  }, [token, selectedRouteId, poolId, vehicleId, assignRiderId]);

  useEffect(() => {
    load();
  }, [token]);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) || routes[0] || null;
  const canOptimise = user?.role === 'delivery_manager' || user?.role === 'admin';

  const handleRunOptimisation = async () => {
    if (!token || !poolId || !vehicleId) return;
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<OptimiseResponse>('/api/routes/optimise', {
        method: 'POST',
        token,
        body: {
          poolingGroupId: poolId,
          vehicleId,
          maxDurationMin: Number(maxDuration),
          savePlan: true,
        },
      });
      setPreviewResult(res);
      if (res.optimisation.isFeasible) {
        setNotice(`Saved best route ${res.routeCode} (${res.optimisation.totalDistanceKm} km).`);
        setShowOptimiser(false);
        load();
        if (res.routePlanId) setSelectedRouteId(res.routePlanId);
      } else {
        setError(`Route cannot fit: ${res.optimisation.infeasibilityReason}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not plan route.');
    } finally {
      setRunning(false);
    }
  };

  const handleAssignRider = async () => {
    if (!token || !activeRoute || !assignRiderId) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/routes/${activeRoute.id}/assign`, {
        method: 'POST',
        token,
        body: { riderId: assignRiderId },
      });
      setNotice(`Assigned driver to trip ${activeRoute.route_code}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign driver.');
    }
  };

  const openTelemetryForRoute = useCallback(
    (route: RoutePlanRecord) => {
      const matchedRider = route.rider_id ? riders.find((r) => r.id === route.rider_id) : undefined;
      const target = buildRiderTargetFromRoute(route, matchedRider);
      setTelemetryTarget(target);
      setDrawerOpen(true);
    },
    [riders]
  );

  const openTelemetryForRosterRider = useCallback(
    (rider: RiderRecord) => {
      const assignedRoute =
        routes.find((rt) => rt.rider_id === rider.id && ['in_progress', 'assigned'].includes(rt.status)) ||
        routes.find((rt) => rt.rider_id === rider.id) ||
        null;
      setTelemetryTarget(buildRiderTargetFromRoster(rider, assignedRoute));
      setDrawerOpen(true);
    },
    [routes]
  );

  const handleInspectActiveRouteTelemetry = useCallback(() => {
    if (activeRoute) {
      openTelemetryForRoute(activeRoute);
    }
  }, [activeRoute, openTelemetryForRoute]);

  const mapStops: MapStopPoint[] = useMemo(() => {
    if (previewResult && !previewResult.optimisation.isFeasible) {
      return previewResult.optimisation.stops.map((s) => ({
        stop_sequence: s.stopSequence,
        stop_type: s.stopType,
        business_name: s.businessName,
        locality: s.locality,
        address: s.address,
        lat: s.lat,
        lng: s.lng,
        window_start: s.windowStart,
        window_end: s.windowEnd,
        estimated_arrival_min: s.estimatedArrivalMin,
        leg_distance_km: s.legDistanceKm,
      }));
    }
    return activeRoute?.stops || [];
  }, [previewResult, activeRoute]);

  const isViewingTargetRoute = Boolean(
    telemetryTarget?.route && activeRoute && telemetryTarget.route.id === activeRoute.id
  );

  return (
    <AppShell
      title="Live Map & Routes"
      subtitle="Best delivery order, live vehicle movement, and driver GPS & battery check"
      actions={
        canOptimise && (
          <button
            type="button"
            onClick={() => setShowOptimiser((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal size={15} />
            <span>{showOptimiser ? 'Hide planner' : 'Plan new route'}</span>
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

      {/* Collapsible Route Planner Panel */}
      {canOptimise && showOptimiser && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block caption-1 text-slate-700 mb-1">Approved shared trip</label>
              <select
                value={poolId}
                onChange={(e) => setPoolId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
              >
                {approvedPools.length === 0 && <option value="">No approved trips ready</option>}
                {approvedPools.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.group_code} ({formatStatusLabel(g.status)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block caption-1 text-slate-700 mb-1">Vehicle</label>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 bg-white"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} ({v.max_weight_kg} kg)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block caption-1 text-slate-700 mb-1">Max trip time (minutes)</label>
              <input
                type="number"
                min={30}
                max={240}
                value={maxDuration}
                onChange={(e) => setMaxDuration(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
              />
            </div>
            <button
              type="button"
              disabled={running || !poolId || !vehicleId}
              onClick={handleRunOptimisation}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] disabled:opacity-50 button-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              {running ? 'Planning...' : 'Find best route'}
            </button>
          </div>

          {previewResult && !previewResult.optimisation.isFeasible && (
            <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200">
              <p className="body-4 text-amber-900">Route cannot fit with this vehicle or time limit</p>
              <p className="caption-2 text-amber-800 mt-1">{previewResult.optimisation.infeasibilityReason}</p>
              <p className="caption-1 text-slate-900 mt-1">
                Try instead: {previewResult.optimisation.suggestedAlternative}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Live Driver GPS & Battery Quick Inspect Strip */}
      {!loading && riders.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl mb-6 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Radio size={15} className="text-[#0D9488]" />
              <h2 className="title-4 text-slate-900">Live Driver GPS & Battery</h2>
            </div>
            <span className="caption-5 text-slate-500">Click any driver to check live location & battery</span>
          </div>
          <div className="divide-y sm:divide-y-0 sm:divide-x divide-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {riders.map((rider) => {
              const linkedRoute =
                routes.find((rt) => rt.rider_id === rider.id && ['in_progress', 'assigned'].includes(rt.status)) ||
                routes.find((rt) => rt.rider_id === rider.id) ||
                null;
              const isSelectedTarget = drawerOpen && telemetryTarget?.riderId === rider.id;
              return (
                <div
                  key={rider.id}
                  className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                    isSelectedTarget ? 'bg-emerald-50/50' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="body-5 text-slate-900 truncate">{rider.full_name}</p>
                    <p className="caption-5 text-slate-500 truncate">
                      {linkedRoute ? `${linkedRoute.route_code} · ${linkedRoute.vehicle_label}` : `${rider.home_locality} · ${formatStatusLabel(rider.availability_status)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openTelemetryForRosterRider(rider)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <BatteryCharging size={14} className="text-[#14532D]" />
                    <span>GPS & Battery</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {loading ? (
        <div className="h-96 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : routes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="title-2 text-slate-900">No planned routes yet</p>
          <p className="caption-2 text-slate-500 mt-1">
            Click Plan new route above once shops approve a shared trip.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Route Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 self-start overflow-hidden">
            {routes.map((rt) => {
              const selected = activeRoute?.id === rt.id;
              return (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => { setSelectedRouteId(rt.id); setPreviewResult(null); setSimulatedStopSeq(null); }}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono caption-3 text-[#0D9488]">{rt.route_code}</span>
                    <span className="caption-4 text-slate-600">{formatStatusLabel(rt.status)}</span>
                  </div>
                  <p className="body-4 text-slate-900 mt-1">{rt.pool_title}</p>
                  <p className="caption-5 text-slate-500 mt-1 tabular-nums">
                    {rt.total_distance_km} km shared · {rt.estimated_duration_min} min · {rt.rider_name || 'No driver yet'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Map & Stop Sequence */}
          {activeRoute && (
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div className="min-w-0">
                    <h2 className="title-1 text-slate-900">
                      {activeRoute.route_code} · {activeRoute.vehicle_label}
                    </h2>
                    <p className="caption-2 text-slate-500 tabular-nums">
                      {activeRoute.total_distance_km} km shared vs {activeRoute.baseline_distance_km} km alone · {activeRoute.estimated_duration_min} min · {activeRoute.total_weight_kg} kg
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openTelemetryForRoute(activeRoute)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <BatteryCharging size={14} className="text-[#0D9488]" />
                      <span>Driver GPS & Battery</span>
                    </button>

                    {canOptimise && activeRoute.status !== 'completed' && (
                      <>
                        <select
                          value={assignRiderId}
                          onChange={(e) => setAssignRiderId(e.target.value)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 body-6 bg-white"
                        >
                          {riders.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.full_name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAssignRider}
                          className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Assign driver
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <RouteMap
                  stops={mapStops}
                  vehicleLabel={activeRoute.vehicle_label}
                  totalDistanceKm={
                    previewResult && !previewResult.optimisation.isFeasible
                      ? previewResult.optimisation.totalDistanceKm
                      : activeRoute.total_distance_km
                  }
                  estimatedDurationMin={
                    previewResult && !previewResult.optimisation.isFeasible
                      ? previewResult.optimisation.estimatedDurationMin
                      : activeRoute.estimated_duration_min
                  }
                  onActiveStopChange={setSimulatedStopSeq}
                  onTelemetryUpdate={setLiveTelemetry}
                  onInspectTelemetry={handleInspectActiveRouteTelemetry}
                  togglePlaySignal={togglePlaySignal}
                  centerVehicleSignal={centerVehicleSignal}
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
                  <h3 className="title-3 text-slate-900">Stop order</h3>
                  {simulatedStopSeq !== null && (
                    <span className="caption-3 text-[#0D9488] tabular-nums">
                      Heading to Stop {simulatedStopSeq}
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="py-2.5 px-4 caption-3 text-slate-600">#</th>
                        <th className="py-2.5 px-4 caption-3 text-slate-600">Action</th>
                        <th className="py-2.5 px-4 caption-3 text-slate-600">Shop / Customer</th>
                        <th className="py-2.5 px-4 caption-3 text-slate-600">Deliver By</th>
                        <th className="py-2.5 px-4 caption-3 text-slate-600 text-right">Next km</th>
                        <th className="py-2.5 px-4 caption-3 text-slate-600">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeRoute.stops.map((s) => {
                        const isTarget = simulatedStopSeq === s.stop_sequence;
                        return (
                          <tr key={s.id} className={isTarget ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}>
                            <td className="py-2.5 px-4 font-mono body-4 text-slate-900 tabular-nums">{s.stop_sequence}</td>
                            <td className="py-2.5 px-4">
                              <span className={`caption-3 ${s.stop_type === 'pickup' ? 'text-[#14532D]' : 'text-[#0D9488]'}`}>
                                {s.stop_type === 'pickup' ? 'Pick up' : 'Drop off'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="body-5 text-slate-900">
                                {s.stop_type === 'pickup' ? s.business_name : s.customer_name}
                              </p>
                              <p className="caption-5 text-slate-500">{s.locality}</p>
                            </td>
                            <td className="py-2.5 px-4 font-mono caption-2 text-slate-700 tabular-nums whitespace-nowrap">
                              {s.window_start} – {s.window_end}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono caption-2 text-slate-700 tabular-nums">
                              +{s.leg_distance_km.toFixed(2)} km
                            </td>
                            <td className="py-2.5 px-4 caption-3 text-slate-700">
                              {isTarget ? 'On the way (live)' : formatStatusLabel(s.status)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <RiderTelemetryDrawer
        open={drawerOpen}
        target={telemetryTarget}
        liveTelemetry={liveTelemetry}
        isViewingTargetRoute={isViewingTargetRoute}
        onClose={() => setDrawerOpen(false)}
        onSelectRoute={(routeId) => {
          setSelectedRouteId(routeId);
          setPreviewResult(null);
          setSimulatedStopSeq(null);
          const nextRoute = routes.find((r) => r.id === routeId);
          if (nextRoute) {
            const matchedRider = nextRoute.rider_id ? riders.find((r) => r.id === nextRoute.rider_id) : undefined;
            const nextTarget = buildRiderTargetFromRoute(nextRoute, matchedRider);
            setTelemetryTarget(nextTarget);
          }
        }}
        onToggleSimulation={() => setTogglePlaySignal((s) => s + 1)}
        onLocateOnMap={() => {
          setCenterVehicleSignal((s) => s + 1);
          setDrawerOpen(false);
        }}
      />
    </AppShell>
  );
}

