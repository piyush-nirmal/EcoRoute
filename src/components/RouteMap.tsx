import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowCounterClockwise, Pause, Play, Truck } from '@phosphor-icons/react';

export interface MapStopPoint {
  stop_sequence: number;
  stop_type: 'pickup' | 'delivery';
  business_name: string;
  customer_name?: string;
  locality: string;
  address: string;
  lat: number;
  lng: number;
  window_start: string;
  window_end: string;
  estimated_arrival_min: number;
  leg_distance_km?: number;
  package_weight_kg?: number;
  status?: string;
}

interface SegmentInfo {
  from: MapStopPoint;
  to: MapStopPoint;
  startT: number;
  endT: number;
  distKm: number;
  bearingDeg: number;
}

export interface LiveTelemetrySnapshot {
  lat: number;
  lng: number;
  bearingDeg: number;
  speedKmph: number;
  isPlaying: boolean;
  playbackSpeed: 1 | 2 | 5;
  progress: number;
  distanceCoveredKm: number;
  totalDistanceKm: number;
  elapsedMin: number;
  estimatedDurationMin: number;
  completedStops: number;
  totalStops: number;
  liveLoadKg: number;
  targetStop: MapStopPoint | null;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  if (Math.abs(lat1 - lat2) < 1e-6 && Math.abs(lng1 - lng2) < 1e-6) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lng2 - lng1) * Math.PI) / 180);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function esc(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildVehicleHtml(bearingDeg: number): string {
  // Clean SVG arrow + cargo badge pointing in travel direction
  return `<div style="width:36px;height:36px;border-radius:9999px;background:#14532D;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(20,83,45,0.45);display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(bearingDeg)}deg);transition:transform 80ms linear;">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 3L19 19L12 15.5L5 19L12 3Z" fill="#2DD4BF" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
  </div>`;
}

export function RouteMap({
  stops,
  vehicleLabel = 'Assigned EV Cargo',
  totalDistanceKm,
  estimatedDurationMin,
  routeColor = '#14532D',
  onActiveStopChange,
  onTelemetryUpdate,
  onInspectTelemetry,
  togglePlaySignal = 0,
  centerVehicleSignal = 0,
}: {
  stops: MapStopPoint[];
  vehicleLabel?: string;
  totalDistanceKm?: number;
  estimatedDurationMin?: number;
  routeColor?: string;
  onActiveStopChange?: (stopSequence: number | null) => void;
  onTelemetryUpdate?: (snapshot: LiveTelemetrySnapshot) => void;
  onInspectTelemetry?: () => void;
  togglePlaySignal?: number;
  centerVehicleSignal?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const staticLayerRef = useRef<L.LayerGroup | null>(null);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const vehicleMarkerRef = useRef<L.Marker | null>(null);
  const lastTelemetryEmitRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 5>(2);
  const [progress, setProgress] = useState(0); // 0..1

  const segments: SegmentInfo[] = useMemo(() => {
    if (stops.length < 2) return [];
    const raw: Array<{ from: MapStopPoint; to: MapStopPoint; weight: number; distKm: number; bearingDeg: number }> = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      const distKm = b.leg_distance_km ?? haversineKm(a.lat, a.lng, b.lat, b.lng) * 1.28;
      // Ensure co-located pickups still have a brief visual pause weight
      const weight = Math.max(0.18, distKm);
      raw.push({
        from: a,
        to: b,
        weight,
        distKm,
        bearingDeg: distKm > 0.005 ? computeBearingDeg(a.lat, a.lng, b.lat, b.lng) : 0,
      });
    }
    const totalWeight = raw.reduce((s, r) => s + r.weight, 0) || 1;
    let acc = 0;
    return raw.map((r) => {
      const startT = acc / totalWeight;
      acc += r.weight;
      const endT = acc / totalWeight;
      return {
        from: r.from,
        to: r.to,
        startT,
        endT,
        distKm: r.distKm,
        bearingDeg: r.bearingDeg,
      };
    });
  }, [stops]);

  const computedTotalKm = useMemo(() => {
    if (totalDistanceKm !== undefined) return totalDistanceKm;
    return segments.reduce((s, seg) => s + seg.distKm, 0);
  }, [totalDistanceKm, segments]);

  const computedDurationMin = useMemo(() => {
    if (estimatedDurationMin !== undefined) return estimatedDurationMin;
    if (stops.length === 0) return 0;
    return Math.max(10, Math.round(stops[stops.length - 1].estimated_arrival_min));
  }, [estimatedDurationMin, stops]);

  const stopsKey = useMemo(
    () => stops.map((s) => `${s.stop_sequence}:${s.stop_type}:${s.lat.toFixed(5)}:${s.lng.toFixed(5)}`).join('|'),
    [stops]
  );

  // Reset simulation when route stops actually change
  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
  }, [stopsKey]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [19.1915, 72.9675],
      zoom: 13,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const staticGroup = L.layerGroup().addTo(map);
    const trailLine = L.polyline([], {
      color: '#0D9488',
      weight: 5,
      opacity: 0.95,
    }).addTo(map);

    mapRef.current = map;
    staticLayerRef.current = staticGroup;
    trailLineRef.current = trailLine;

    return () => {
      map.remove();
      mapRef.current = null;
      staticLayerRef.current = null;
      trailLineRef.current = null;
      vehicleMarkerRef.current = null;
    };
  }, []);

  // Draw static route markers & planned dashed path when stops update
  useEffect(() => {
    const map = mapRef.current;
    const group = staticLayerRef.current;
    const trail = trailLineRef.current;
    if (!map || !group || !trail) return;

    group.clearLayers();
    trail.setLatLngs([]);
    if (vehicleMarkerRef.current) {
      vehicleMarkerRef.current.remove();
      vehicleMarkerRef.current = null;
    }

    if (stops.length === 0) return;

    const latLngs: L.LatLngExpression[] = [];

    stops.forEach((s) => {
      const pos: L.LatLngExpression = [s.lat, s.lng];
      latLngs.push(pos);

      const isPickup = s.stop_type === 'pickup';
      const bg = isPickup ? '#14532D' : '#0D9488';

      const icon = L.divIcon({
        className: 'ecoroute-marker',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;font-family:Manrope,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${s.stop_sequence}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker(pos, { icon });
      marker.bindPopup(
        `<div style="font-family:Manrope,sans-serif;min-width:180px;">
          <div style="font-size:11px;font-weight:700;color:${bg};text-transform:uppercase;">Stop ${s.stop_sequence} · ${esc(s.stop_type)}</div>
          <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${esc(isPickup ? s.business_name : s.customer_name || s.locality)}</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">${esc(s.address)}</div>
          <div style="font-size:11px;color:#64748b;margin-top:4px;">Window: ${esc(s.window_start)} to ${esc(s.window_end)} · ETA +${Math.round(s.estimated_arrival_min)} min</div>
        </div>`
      );
      marker.addTo(group);
    });

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: routeColor,
        weight: 4,
        opacity: 0.45,
        dashArray: '6, 6',
      }).addTo(group);
    }

    // Create live vehicle marker at stop 1
    const first = stops[0];
    const initialBearing = segments[0]?.bearingDeg ?? 0;
    const vIcon = L.divIcon({
      className: 'ecoroute-vehicle-marker',
      html: buildVehicleHtml(initialBearing),
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
    const vMarker = L.marker([first.lat, first.lng], {
      icon: vIcon,
      zIndexOffset: 1000,
    }).addTo(map);
    vMarker.bindPopup(
      `<div style="font-family:Manrope,sans-serif;">
        <div style="font-size:11px;font-weight:700;color:#14532D;">LIVE VEHICLE TRACKING</div>
        <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${esc(vehicleLabel)}</div>
      </div>`
    );
    vehicleMarkerRef.current = vMarker;

    const bounds = L.latLngBounds(latLngs);
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, [stops, routeColor, vehicleLabel, segments]);

  // Animate progress via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || segments.length === 0) return;

    let rafId = 0;
    let lastTs = performance.now();
    // Base full-route playback takes ~18 seconds at 1x
    const baseDurationMs = 18000;

    const step = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setProgress((prev) => {
        const next = prev + (dt * speed) / baseDurationMs;
        if (next >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, speed, segments.length]);

  // Compute current vehicle position, completed trail, active target stop, and cargo load
  const simState = useMemo(() => {
    if (stops.length === 0) {
      return {
        lat: 19.1915,
        lng: 72.9675,
        bearingDeg: 0,
        trail: [] as L.LatLngExpression[],
        targetStop: null as MapStopPoint | null,
        completedStops: 0,
        distanceCoveredKm: 0,
        elapsedMin: 0,
        liveLoadKg: 0,
      };
    }
    if (segments.length === 0 || progress <= 0) {
      const s0 = stops[0];
      return {
        lat: s0.lat,
        lng: s0.lng,
        bearingDeg: segments[0]?.bearingDeg ?? 0,
        trail: [[s0.lat, s0.lng]] as L.LatLngExpression[],
        targetStop: stops[1] || s0,
        completedStops: 0,
        distanceCoveredKm: 0,
        elapsedMin: 0,
        liveLoadKg: s0.stop_type === 'pickup' ? s0.package_weight_kg || 0 : 0,
      };
    }

    let activeSeg = segments[segments.length - 1];
    let activeIdx = segments.length - 1;
    for (let i = 0; i < segments.length; i++) {
      if (progress <= segments[i].endT || i === segments.length - 1) {
        activeSeg = segments[i];
        activeIdx = i;
        break;
      }
    }

    const span = Math.max(1e-6, activeSeg.endT - activeSeg.startT);
    const localT = Math.max(0, Math.min(1, (progress - activeSeg.startT) / span));
    const lat = activeSeg.from.lat + (activeSeg.to.lat - activeSeg.from.lat) * localT;
    const lng = activeSeg.from.lng + (activeSeg.to.lng - activeSeg.from.lng) * localT;

    const trail: L.LatLngExpression[] = stops
      .slice(0, activeIdx + 1)
      .map((s) => [s.lat, s.lng] as L.LatLngExpression);
    trail.push([lat, lng]);

    const visitedCount = progress >= 1 ? stops.length : activeIdx + 1;
    let loadKg = 0;
    for (let i = 0; i < visitedCount; i++) {
      const st = stops[i];
      const w = st.package_weight_kg || 0;
      loadKg += st.stop_type === 'pickup' ? w : -w;
    }

    const distBefore = segments.slice(0, activeIdx).reduce((s, x) => s + x.distKm, 0);
    const distanceCoveredKm = Math.min(computedTotalKm, distBefore + activeSeg.distKm * localT);
    const elapsedMin = Math.round(computedDurationMin * progress);

    return {
      lat,
      lng,
      bearingDeg: activeSeg.bearingDeg,
      trail,
      targetStop: progress >= 1 ? stops[stops.length - 1] : activeSeg.to,
      completedStops: visitedCount,
      distanceCoveredKm,
      elapsedMin,
      liveLoadKg: Math.max(0, loadKg),
    };
  }, [stops, segments, progress, computedTotalKm, computedDurationMin]);

  const prevPlaySignalRef = useRef(togglePlaySignal);
  const prevCenterSignalRef = useRef(centerVehicleSignal);

  useEffect(() => {
    if (togglePlaySignal !== prevPlaySignalRef.current) {
      prevPlaySignalRef.current = togglePlaySignal;
      if (segments.length > 0) {
        if (progress >= 1) setProgress(0);
        setIsPlaying((p) => !p);
      }
    }
  }, [togglePlaySignal, segments.length, progress]);

  useEffect(() => {
    if (centerVehicleSignal !== prevCenterSignalRef.current) {
      prevCenterSignalRef.current = centerVehicleSignal;
      if (mapRef.current) {
        mapRef.current.panTo([simState.lat, simState.lng], { animate: true });
      }
    }
  }, [centerVehicleSignal, simState.lat, simState.lng]);

  // Move Leaflet vehicle marker & update completed trail polyline smoothly
  useEffect(() => {
    const marker = vehicleMarkerRef.current;
    const trail = trailLineRef.current;
    if (marker) {
      marker.setLatLng([simState.lat, simState.lng]);
      const el = marker.getElement();
      if (el) {
        const inner = el.firstElementChild as HTMLElement | null;
        if (inner) {
          inner.style.transform = `rotate(${Math.round(simState.bearingDeg)}deg)`;
        }
      }
    }
    if (trail) {
      trail.setLatLngs(simState.trail);
    }
    if (onActiveStopChange) {
      onActiveStopChange(progress > 0 && simState.targetStop ? simState.targetStop.stop_sequence : null);
    }

    if (onTelemetryUpdate) {
      const now = performance.now();
      const shouldEmitNow = !isPlaying || progress === 0 || progress >= 1 || now - lastTelemetryEmitRef.current >= 100;
      if (shouldEmitNow) {
        lastTelemetryEmitRef.current = now;
        const speedKmph = isPlaying && progress > 0 && progress < 1 ? 22.0 : 0;
        onTelemetryUpdate({
          lat: simState.lat,
          lng: simState.lng,
          bearingDeg: simState.bearingDeg,
          speedKmph,
          isPlaying,
          playbackSpeed: speed,
          progress,
          distanceCoveredKm: simState.distanceCoveredKm,
          totalDistanceKm: computedTotalKm,
          elapsedMin: simState.elapsedMin,
          estimatedDurationMin: computedDurationMin,
          completedStops: simState.completedStops,
          totalStops: stops.length,
          liveLoadKg: simState.liveLoadKg,
          targetStop: simState.targetStop,
        });
      }
    }
  }, [
    simState,
    progress,
    isPlaying,
    speed,
    computedTotalKm,
    computedDurationMin,
    stops.length,
    onActiveStopChange,
    onTelemetryUpdate,
  ]);

  const handlePlayPause = () => {
    if (segments.length === 0) return;
    if (progress >= 1) {
      setProgress(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setProgress(0);
  };

  return (
    <div className="space-y-3">
      <div className="relative w-full h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        <div ref={containerRef} className="w-full h-full z-10" />

        {/* Live Telemetry Overlay Chip inside Map */}
        {stops.length >= 2 && (
          <div className="absolute top-3 right-3 z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2.5 max-w-[270px]">
            <div className="flex items-center gap-2">
              <Truck size={15} weight="bold" className="text-[#14532D] shrink-0" />
              <span className="caption-3 text-slate-900 truncate">{vehicleLabel}</span>
            </div>
            <p className="caption-5 text-slate-600 mt-1">
              {progress >= 1
                ? 'All deliveries finished'
                : progress === 0
                ? `Ready at Stop 1 (${stops[0].locality})`
                : `Heading to Stop ${simState.targetStop?.stop_sequence} · ${simState.targetStop?.locality}`}
            </p>
            <div className="mt-1.5 flex items-center gap-3 font-mono caption-5 text-slate-800 tabular-nums">
              <span>{simState.distanceCoveredKm.toFixed(2)} / {computedTotalKm.toFixed(2)} km</span>
              <span>·</span>
              <span>{simState.elapsedMin} / {computedDurationMin} min</span>
            </div>
            {onInspectTelemetry && (
              <button
                type="button"
                onClick={onInspectTelemetry}
                className="mt-2 pt-2 border-t border-slate-200 w-full text-left caption-3 text-[#0D9488] hover:text-[#14532D] transition-colors cursor-pointer"
              >
                Check live GPS & battery →
              </button>
            )}
          </div>
        )}

        {/* Map Legend */}
        <div className="absolute bottom-3 left-3 z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 caption-4 text-slate-800">
            <span className="inline-block w-3 h-3 rounded-full bg-[#14532D]" /> Shop pickup
          </span>
          <span className="inline-flex items-center gap-1.5 caption-4 text-slate-800">
            <span className="inline-block w-3 h-3 rounded-full bg-[#0D9488]" /> Customer drop
          </span>
          <span className="inline-flex items-center gap-1.5 caption-4 text-slate-800">
            <span className="inline-block w-4 h-1 rounded-full bg-[#0D9488]" /> Driven so far
          </span>
        </div>
      </div>

      {/* Simulation Playback Bar */}
      {stops.length >= 2 && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause size={14} weight="bold" /> : <Play size={14} weight="bold" />}
              <span>{isPlaying ? 'Pause' : progress >= 1 ? 'Replay' : 'Play live route'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset simulation"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 button-xsm cursor-pointer"
            >
              <ArrowCounterClockwise size={14} />
              <span>Reset</span>
            </button>

            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {([1, 2, 5] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setSpeed(spd)}
                  className={`px-2 py-1 rounded-md caption-4 tabular-nums transition-colors cursor-pointer ${
                    speed === spd ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 flex items-center gap-3 min-w-0">
            <input
              type="range"
              aria-label="Route simulation progress"
              min={0}
              max={1000}
              value={Math.round(progress * 1000)}
              onChange={(e) => {
                setIsPlaying(false);
                setProgress(Number(e.target.value) / 1000);
              }}
              className="w-full accent-[#14532D] cursor-pointer"
            />
            <span className="font-mono caption-4 text-slate-700 tabular-nums shrink-0 w-24 text-right">
              Stop {simState.completedStops}/{stops.length} · {simState.liveLoadKg.toFixed(1)} kg
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
