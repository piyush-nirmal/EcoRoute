import { useEffect, useMemo } from 'react';
import {
  BatteryCharging,
  Compass,
  Crosshair,
  Gauge,
  MapPin,
  NavigationArrow,
  Package,
  Pause,
  Phone,
  Play,
  Radio,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import type { LiveTelemetrySnapshot } from './RouteMap';
import type { DeliveryEventRecord, RiderRecord, RoutePlanRecord } from '../types/ecoroute';

function formatCompass(bearing: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round((((bearing % 360) + 360) % 360) / 22.5) % 16];
}

function deriveBatteryTelemetry({
  fuelType,
  consumptionPerKm,
  distanceCoveredKm,
  totalDistanceKm,
  liveLoadKg,
  maxWeightKg,
  isPlaying,
  routeStatus,
  seedKey,
}: {
  fuelType: string;
  consumptionPerKm: number;
  distanceCoveredKm: number;
  totalDistanceKm: number;
  liveLoadKg: number;
  maxWeightKg: number;
  isPlaying: boolean;
  routeStatus?: string;
  seedKey: string;
}) {
  // Deterministic initial SoC offset per vehicle/rider ID so each rider feels distinct yet reproducible
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) % 97;
  }
  const baseSocPct = routeStatus === 'completed' ? 88 : 78 + (hash % 15); // 78%–92% starting charge

  const isElectric = fuelType === 'electric';
  const isCng = fuelType === 'cng';
  const effectiveDistKm =
    distanceCoveredKm > 0
      ? distanceCoveredKm
      : routeStatus === 'completed'
      ? totalDistanceKm
      : 0;

  if (isElectric) {
    // Piaggio Ape E-City Cargo Li-Ion pack (~7.5 kWh usable capacity, 48V nominal architecture)
    const packCapacityKwh = 7.5;
    const loadMultiplier = 1 + (Math.min(1, liveLoadKg / Math.max(1, maxWeightKg)) * 0.14);
    const kwhUsed = effectiveDistKm * consumptionPerKm * loadMultiplier;
    const initialKwh = (baseSocPct / 100) * packCapacityKwh;
    const remainingKwh = Math.max(0.45, initialKwh - kwhUsed);
    const socPct = Math.max(6, Math.min(100, Math.round((remainingKwh / packCapacityKwh) * 100)));
    const remainingRangeKm = remainingKwh / Math.max(0.03, consumptionPerKm);
    const voltageV = 46.2 + (socPct / 100) * 7.6 - (isPlaying ? 0.6 : 0);
    const packTempC = 31.4 + (isPlaying ? 2.4 : 0.4) + (liveLoadKg > 0 ? 0.9 : 0);
    const drawWatts = isPlaying ? Math.round(1450 * loadMultiplier) : 45;
    const healthLabel = socPct > 45 ? 'Good' : socPct >= 20 ? 'Charge soon' : 'Low battery';

    return {
      isElectric: true,
      unitLabel: 'kWh',
      levelPct: socPct,
      healthLabel,
      remainingCapacity: remainingKwh,
      totalCapacity: packCapacityKwh,
      usedAmount: kwhUsed,
      remainingRangeKm,
      voltageLabel: `${voltageV.toFixed(1)} V`,
      tempLabel: `${packTempC.toFixed(1)}°C`,
      instantDrawLabel: `${drawWatts} W`,
      efficiencyLabel: `${consumptionPerKm.toFixed(3)} kWh/km`,
    };
  }

  // Fallback for Petrol Two Wheeler or CNG Mini Van assigned to a route/rider
  const tankCapacity = isCng ? 8.0 : 5.3; // kg CNG or Litres petrol
  const tankUnit = isCng ? 'kg' : 'L';
  const usedAmount = effectiveDistKm * consumptionPerKm;
  const initialAmt = (baseSocPct / 100) * tankCapacity;
  const remainingAmt = Math.max(0.3, initialAmt - usedAmount);
  const levelPct = Math.max(6, Math.min(100, Math.round((remainingAmt / tankCapacity) * 100)));
  const remainingRangeKm = remainingAmt / Math.max(0.015, consumptionPerKm);
  const healthLabel = levelPct > 45 ? 'Good' : levelPct >= 20 ? 'Refuel soon' : 'Low fuel';

  return {
    isElectric: false,
    unitLabel: tankUnit,
    levelPct,
    healthLabel,
    remainingCapacity: remainingAmt,
    totalCapacity: tankCapacity,
    usedAmount,
    remainingRangeKm,
    voltageLabel: isCng ? '200 bar CNG' : '12.6 V Aux',
    tempLabel: isPlaying ? '68.0°C' : '36.5°C',
    instantDrawLabel: isPlaying ? `${(consumptionPerKm * 22).toFixed(2)} ${tankUnit}/hr` : `0.00 ${tankUnit}/hr`,
    efficiencyLabel: `${consumptionPerKm.toFixed(3)} ${tankUnit}/km`,
  };
}

export interface RiderTelemetryTarget {
  riderId: string;
  riderName: string;
  riderPhone: string;
  licenseNo: string;
  availabilityStatus: 'available' | 'on_route' | 'offline';
  homeLocality: string;
  vehicleLabel: string;
  registrationNo: string;
  fuelType: string;
  consumptionPerKm: number;
  maxWeightKg: number;
  maxVolumeL: number;
  route: RoutePlanRecord | null;
}

export function buildRiderTargetFromRoute(route: RoutePlanRecord, matchedRider?: RiderRecord): RiderTelemetryTarget {
  const hasRider = Boolean(route.rider_id);
  return {
    riderId: route.rider_id || `vehicle-${route.vehicle_id}`,
    riderName: hasRider ? (route.rider_name || matchedRider?.full_name || 'Assigned Driver') : 'No driver assigned yet',
    riderPhone: hasRider ? (route.rider_phone || matchedRider?.phone || 'Not saved') : 'Waiting driver',
    licenseNo: hasRider ? (route.rider_license_no || matchedRider?.license_no || 'Verified') : 'No driver yet',
    availabilityStatus: hasRider ? (route.rider_availability || matchedRider?.availability_status || 'on_route') : 'available',
    homeLocality: hasRider ? (route.rider_home_locality || matchedRider?.home_locality || route.stops[0]?.locality || 'Thane West') : (route.stops[0]?.locality || 'Thane West'),
    vehicleLabel: route.vehicle_label,
    registrationNo: route.registration_no,
    fuelType: route.fuel_type,
    consumptionPerKm: route.fuel_consumption_per_km ?? (route.fuel_type === 'electric' ? 0.065 : route.fuel_type === 'cng' ? 0.045 : 0.028),
    maxWeightKg: route.max_weight_kg,
    maxVolumeL: route.max_volume_l ?? 950,
    route,
  };
}

export function buildRiderTargetFromRoster(rider: RiderRecord, route: RoutePlanRecord | null): RiderTelemetryTarget {
  return {
    riderId: rider.id,
    riderName: rider.full_name,
    riderPhone: rider.phone,
    licenseNo: rider.license_no,
    availabilityStatus: rider.availability_status,
    homeLocality: rider.home_locality,
    vehicleLabel: route?.vehicle_label || rider.assigned_vehicle_label || 'Piaggio Ape E-City Cargo (EV)',
    registrationNo: route?.registration_no || rider.assigned_vehicle_reg || 'Pool Standby',
    fuelType: route?.fuel_type || rider.assigned_vehicle_fuel || 'electric',
    consumptionPerKm:
      route?.fuel_consumption_per_km ??
      rider.assigned_vehicle_consumption_per_km ??
      0.065,
    maxWeightKg: route?.max_weight_kg ?? rider.assigned_vehicle_max_weight_kg ?? 320,
    maxVolumeL: route?.max_volume_l ?? rider.assigned_vehicle_max_volume_l ?? 950,
    route,
  };
}

export function RiderTelemetryDrawer({
  open,
  target,
  liveTelemetry,
  isViewingTargetRoute,
  onClose,
  onSelectRoute,
  onToggleSimulation,
  onLocateOnMap,
}: {
  open: boolean;
  target: RiderTelemetryTarget | null;
  liveTelemetry: LiveTelemetrySnapshot | null;
  isViewingTargetRoute: boolean;
  onClose: () => void;
  onSelectRoute?: (routeId: string) => void;
  onToggleSimulation?: () => void;
  onLocateOnMap?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const gps = useMemo(() => {
    if (!target) return null;

    const events: DeliveryEventRecord[] = target.route?.delivery_events || [];
    const latestEventWithCoords = events.find((e) => e.lat != null && e.lng != null);
    const firstStop = target.route?.stops[0];
    const lastStop = target.route?.stops[target.route.stops.length - 1];

    // Prefer live map playback coordinates when inspecting the currently loaded route
    if (isViewingTargetRoute && liveTelemetry && target.route) {
      const speedKmph = liveTelemetry.isPlaying ? liveTelemetry.speedKmph : 0;
      return {
        lat: liveTelemetry.lat,
        lng: liveTelemetry.lng,
        bearingDeg: liveTelemetry.bearingDeg,
        compass: formatCompass(liveTelemetry.bearingDeg),
        speedKmph,
        distanceCoveredKm: liveTelemetry.distanceCoveredKm,
        totalDistanceKm: liveTelemetry.totalDistanceKm,
        elapsedMin: liveTelemetry.elapsedMin,
        estimatedDurationMin: liveTelemetry.estimatedDurationMin,
        liveLoadKg: liveTelemetry.liveLoadKg,
        completedStops: liveTelemetry.completedStops,
        totalStops: liveTelemetry.totalStops,
        nextStopLabel:
          liveTelemetry.progress >= 1
            ? 'All stops finished'
            : liveTelemetry.targetStop
            ? `Stop ${liveTelemetry.targetStop.stop_sequence} (${liveTelemetry.targetStop.stop_type === 'pickup' ? 'Pick up' : 'Drop off'}) · ${liveTelemetry.targetStop.locality}`
            : 'Parked at hub',
        sourceLabel: liveTelemetry.isPlaying
          ? `Live moving (${liveTelemetry.playbackSpeed}x speed)`
          : liveTelemetry.progress > 0
          ? 'Paused mid-trip'
          : 'Ready at Stop 1',
        isPlaying: liveTelemetry.isPlaying,
      };
    }

    // Fallback when inspecting a rider from roster or non-selected route
    const standbyLat = latestEventWithCoords?.lat ?? lastStop?.lat ?? firstStop?.lat ?? 19.1874;
    const standbyLng = latestEventWithCoords?.lng ?? lastStop?.lng ?? firstStop?.lng ?? 72.9725;
    const distTotal = target.route?.total_distance_km ?? 0;
    const distDone = target.route?.status === 'completed' ? distTotal : 0;

    return {
      lat: standbyLat,
      lng: standbyLng,
      bearingDeg: 0,
      compass: 'N',
      speedKmph: 0,
      distanceCoveredKm: distDone,
      totalDistanceKm: distTotal,
      elapsedMin: target.route?.status === 'completed' ? target.route.estimated_duration_min : 0,
      estimatedDurationMin: target.route?.estimated_duration_min ?? 0,
      liveLoadKg: target.route?.status === 'completed' ? 0 : target.route?.total_weight_kg ?? 0,
      completedStops: target.route?.stops.filter((s) => s.status === 'completed').length ?? 0,
      totalStops: target.route?.stops.length ?? 0,
      nextStopLabel:
        target.route?.status === 'completed'
          ? 'Trip finished · Back at Thane hub'
          : firstStop
          ? `Stop 1 (${firstStop.stop_type === 'pickup' ? 'Pick up' : 'Drop off'}) · ${firstStop.locality}`
          : `Ready in ${target.homeLocality}`,
      sourceLabel: latestEventWithCoords
        ? 'Last check-in GPS'
        : target.route
        ? 'Waiting at start'
        : 'Parked & ready',
      isPlaying: false,
    };
  }, [target, isViewingTargetRoute, liveTelemetry]);

  const energy = useMemo(() => {
    if (!target || !gps) return null;
    return deriveBatteryTelemetry({
      fuelType: target.fuelType,
      consumptionPerKm: target.consumptionPerKm,
      distanceCoveredKm: gps.distanceCoveredKm,
      totalDistanceKm: gps.totalDistanceKm,
      liveLoadKg: gps.liveLoadKg,
      maxWeightKg: target.maxWeightKg,
      isPlaying: gps.isPlaying,
      routeStatus: target.route?.status,
      seedKey: target.riderId + target.registrationNo,
    });
  }, [target, gps]);

  if (!open || !target || !gps || !energy) return null;

  const socColorClass =
    energy.levelPct > 45
      ? 'bg-[#14532D]'
      : energy.levelPct >= 20
      ? 'bg-amber-600'
      : 'bg-red-600';

  const healthTextClass =
    energy.levelPct > 45
      ? 'text-[#14532D]'
      : energy.levelPct >= 20
      ? 'text-amber-700'
      : 'text-red-700';

  const availLabel =
    target.availabilityStatus === 'on_route'
      ? 'Out on delivery'
      : target.availabilityStatus === 'available'
      ? 'Free & ready'
      : 'Offline';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rider-telemetry-drawer-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Right Slide-Over Panel */}
      <aside className="relative z-10 w-full max-w-lg h-full bg-white border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Top Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="caption-5 text-slate-500">
              {target.route ? `${target.route.route_code} · ${target.registrationNo}` : `Vehicle ready · ${target.registrationNo}`}
            </p>
            <h2 id="rider-telemetry-drawer-title" className="title-1 text-slate-900 truncate mt-0.5">
              {target.riderName}
            </h2>
            <p className="caption-4 text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={target.availabilityStatus === 'on_route' ? 'text-[#0D9488] font-medium' : 'text-slate-700'}>
                {availLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{target.homeLocality}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{target.licenseNo}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close driver status panel"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Telemetry Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Control Strip: Sync Playback / Switch Route */}
          <div className="px-6 py-4 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Radio size={16} className={gps.isPlaying ? 'text-[#0D9488]' : 'text-slate-500'} />
              <span className="caption-4 text-slate-700 truncate">{gps.sourceLabel}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {target.route && !isViewingTargetRoute && onSelectRoute && (
                <button
                  type="button"
                  onClick={() => onSelectRoute(target.route!.id)}
                  className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                >
                  Show on map
                </button>
              )}
              {isViewingTargetRoute && target.route && target.route.stops.length >= 2 && (
                <>
                  {onToggleSimulation && (
                    <button
                      type="button"
                      onClick={onToggleSimulation}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {gps.isPlaying ? <Pause size={13} weight="bold" /> : <Play size={13} weight="bold" />}
                      <span>{gps.isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                  )}
                  {onLocateOnMap && (
                    <button
                      type="button"
                      onClick={onLocateOnMap}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Crosshair size={13} />
                      <span>Find on map</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Section 1: Live GPS Location */}
          <section className="px-6 py-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="title-3 text-slate-900">Live GPS Location</h3>
              <span className="caption-4 text-slate-500 font-mono tabular-nums">
                Signal strong (±4 m)
              </span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="caption-5 text-slate-500">Current Map Coordinates</p>
                <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {gps.lat.toFixed(6)}° N, {gps.lng.toFixed(6)}° E
                </p>
                <p className="caption-4 text-slate-600 truncate">
                  {gps.nextStopLabel}
                </p>
              </div>
              <div
                className="w-12 h-12 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center shrink-0"
                title={`Facing ${Math.round(gps.bearingDeg)} degrees`}
              >
                <NavigationArrow
                  size={18}
                  weight="fill"
                  className="text-[#14532D] transition-transform duration-150"
                  style={{ transform: `rotate(${Math.round(gps.bearingDeg)}deg)` }}
                />
                <span className="font-mono text-[10px] font-semibold text-slate-700 tabular-nums mt-0.5">
                  {gps.compass}
                </span>
              </div>
            </div>

            {/* 4-Cell Motion Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
              <div>
                <p className="caption-5 text-slate-500 flex items-center gap-1">
                  <Gauge size={13} /> Speed
                </p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {gps.speedKmph.toFixed(1)} km/h
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500 flex items-center gap-1">
                  <Compass size={13} /> Direction
                </p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {Math.round(gps.bearingDeg)}° {gps.compass}
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500">Driven</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {gps.distanceCoveredKm.toFixed(2)} / {gps.totalDistanceKm.toFixed(2)} km
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500">Time</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {gps.elapsedMin} / {gps.estimatedDurationMin} min
                </p>
              </div>
            </div>
          </section>

          {/* Section 2: Battery / Fuel Level */}
          <section className="px-6 py-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BatteryCharging size={18} className={healthTextClass} />
                <h3 className="title-3 text-slate-900">
                  {energy.isElectric ? 'Battery Level' : 'Fuel Level'}
                </h3>
              </div>
              <span className={`caption-3 ${healthTextClass}`}>
                {energy.healthLabel}
              </span>
            </div>

            <p className="caption-4 text-slate-600">
              {target.vehicleLabel} · <span className="capitalize">{target.fuelType}</span>
            </p>

            {/* Charge Bar */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {energy.levelPct}%
                </span>
                <span className="font-mono caption-4 text-slate-600 tabular-nums">
                  {energy.remainingCapacity.toFixed(2)} / {energy.totalCapacity.toFixed(2)} {energy.unitLabel} · About {energy.remainingRangeKm.toFixed(1)} km left
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${socColorClass}`}
                  style={{ width: `${energy.levelPct}%` }}
                />
              </div>
            </div>

            {/* Battery / Engine Details */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
              <div>
                <p className="caption-5 text-slate-500">{energy.isElectric ? 'Voltage' : 'Fuel line'}</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {energy.voltageLabel}
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500">Temperature</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {energy.tempLabel}
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500">Power use</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {energy.instantDrawLabel}
                </p>
              </div>
              <div>
                <p className="caption-5 text-slate-500">Used this trip</p>
                <p className="font-mono body-4 text-slate-900 tabular-nums mt-0.5">
                  {energy.usedAmount.toFixed(3)} {energy.unitLabel}
                </p>
              </div>
            </div>

            <p className="caption-5 text-slate-500">
              Average usage: <span className="font-mono tabular-nums">{energy.efficiencyLabel}</span>
            </p>
          </section>

          {/* Section 3: Cargo Weight & Driver Contact */}
          <section className="px-6 py-5 space-y-3">
            <h3 className="title-3 text-slate-900">Load & Driver Details</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-start gap-2.5">
                <Package size={16} className="text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="caption-5 text-slate-500">Weight in vehicle</p>
                  <p className="font-mono body-4 text-slate-900 tabular-nums">
                    {gps.liveLoadKg.toFixed(1)} / {target.maxWeightKg} kg
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone size={16} className="text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="caption-5 text-slate-500">Driver phone</p>
                  <p className="font-mono body-4 text-slate-900 tabular-nums">
                    {target.riderPhone}
                  </p>
                </div>
              </div>
            </div>
            {target.route && (
              <p className="caption-4 text-slate-600">
                Trip: <span className="font-mono text-slate-800">{target.route.group_code}</span> · {target.route.pool_title} · Stops done{' '}
                <span className="font-mono tabular-nums">
                  {gps.completedStops}/{gps.totalStops}
                </span>
              </p>
            )}
          </section>

          {/* Section 4: Trip Checkpoints */}
          <section className="px-6 py-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="title-3 text-slate-900">Trip Checkpoints</h3>
              <ShieldCheck size={16} className="text-[#14532D]" />
            </div>

            {target.route?.delivery_events && target.route.delivery_events.length > 0 ? (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {target.route.delivery_events.map((ev) => (
                  <div key={ev.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-white">
                    <div className="min-w-0">
                      <p className="body-5 text-slate-900 capitalize">
                        {ev.event_type.replace('_', ' ')} {ev.order_code ? `· ${ev.order_code}` : ''}
                      </p>
                      {ev.notes && <p className="caption-5 text-slate-500 truncate">{ev.notes}</p>}
                      {ev.lat != null && ev.lng != null && (
                        <p className="font-mono caption-5 text-slate-600 tabular-nums mt-0.5 flex items-center gap-1">
                          <MapPin size={11} className="text-[#0D9488]" />
                          {ev.lat.toFixed(5)}, {ev.lng.toFixed(5)}
                        </p>
                      )}
                    </div>
                    <span className="font-mono caption-5 text-slate-500 tabular-nums shrink-0">
                      {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            ) : target.route && target.route.stops.length > 0 ? (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {target.route.stops.map((st) => (
                  <div key={st.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-white">
                    <div className="min-w-0">
                      <p className="body-5 text-slate-900">
                        Stop {st.stop_sequence} · {st.stop_type === 'pickup' ? st.business_name : st.customer_name}
                      </p>
                      <p className="font-mono caption-5 text-slate-600 tabular-nums mt-0.5">
                        {st.lat.toFixed(5)}, {st.lng.toFixed(5)} · {st.locality}
                      </p>
                    </div>
                    <span className="caption-4 text-slate-600 capitalize shrink-0">{st.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="caption-4 text-slate-500">
                No active trip checkpoints yet. Assign this driver to a trip to view live stops here.
              </p>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
