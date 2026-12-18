// EcoRoute Mumbai — Heuristic Route Optimisation, Compatibility Matching, Cost Allocation & Sustainability Engine
// Clearly distinguishes Nearest-Neighbour + 2-Opt Local Search Heuristic from exact MIP/OR-Tools solvers.

export interface OrderForLogistics {
  id: string;
  order_code: string;
  business_id: string;
  business_name: string;
  package_category: string;
  package_weight_kg: number;
  package_volume_l: number;
  priority: string;
  window_start: string;
  window_end: string;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  delivery_address: string;
  locality: string;
  delivery_lat: number;
  delivery_lng: number;
}

export interface VehicleSpec {
  id: string;
  label: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_l: number;
  fuel_type: string;
  fuel_consumption_per_km: number;
  emission_factor_kg_per_unit: number;
  cost_per_km_inr: number;
  base_dispatch_cost_inr: number;
}

export interface SustainabilityConfig {
  solo_petrol_l_per_km: number;
  petrol_co2_kg_per_l: number;
  electric_kwh_per_km: number;
  india_grid_co2_kg_per_kwh: number;
  cng_kg_per_km: number;
  cng_co2_kg_per_kg: number;
  road_tortuosity_factor: number;
  urban_speed_kmph: number;
  minimum_share_charge_inr: number;
}

export interface StopNode {
  stopType: 'pickup' | 'delivery';
  orderId: string;
  businessId: string;
  businessName: string;
  address: string;
  locality: string;
  lat: number;
  lng: number;
  windowStart: string;
  windowEnd: string;
  windowStartMin: number;
  windowEndMin: number;
}

export interface OptimisedStop extends StopNode {
  stopSequence: number;
  estimatedArrivalMin: number;
  estimatedArrivalTime: string;
  legDistanceKm: number;
  windowViolated: boolean;
}

export interface RouteOptimisationResult {
  algorithmUsed: 'nearest_neighbour_2opt_heuristic';
  algorithmLabel: string;
  isFeasible: boolean;
  infeasibilityReason: string | null;
  suggestedAlternative: string | null;
  totalDistanceKm: number;
  estimatedDurationMin: number;
  maxDurationMin: number;
  totalWeightKg: number;
  totalVolumeL: number;
  stops: OptimisedStop[];
}

export interface BusinessCostShare {
  businessId: string;
  businessName: string;
  stopCount: number;
  orderCount: number;
  marginalDistanceKm: number;
  minimumChargeInr: number;
  allocatedCostInr: number;
  individualBaselineCostInr: number;
  individualBaselineDistanceKm: number;
  savingsInr: number;
}

export interface ImpactCalculation {
  baselineDistanceKm: number;
  sharedDistanceKm: number;
  distanceSavedKm: number;
  fuelSavedLitres: number;
  baselineCo2Kg: number;
  sharedCo2Kg: number;
  co2AvoidedKg: number;
  assumptionsSummary: string;
}

export interface CandidatePoolGroup {
  candidateKey: string;
  title: string;
  localityCluster: string;
  orderIds: string[];
  businesses: Array<{ id: string; name: string; orderCount: number }>;
  totalOrders: number;
  totalWeightKg: number;
  totalVolumeL: number;
  baselineDistanceKm: number;
  sharedDistanceKm: number;
  distanceSavedKm: number;
  estimatedDurationMin: number;
  totalSharedCostInr: number;
  baselineTotalCostInr: number;
  estimatedSavingsInr: number;
  compatibilityScore: number;
  packageCompatibilityNote: string;
  recommendedVehicleId: string;
  recommendedVehicleLabel: string;
  isFeasible: boolean;
  constraintNotes: string;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function timeToMin(hhmm: string): number {
  const parts = hhmm.split(':');
  if (parts.length !== 2) return 600;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return 600;
  return h * 60 + m;
}

export function minToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.round(totalMin));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function roadDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  tortuosityFactor = 1.28
): number {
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
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c * tortuosityFactor;
}

function buildStopNodes(orders: OrderForLogistics[]): StopNode[] {
  const nodes: StopNode[] = [];
  for (const o of orders) {
    nodes.push({
      stopType: 'pickup',
      orderId: o.id,
      businessId: o.business_id,
      businessName: o.business_name,
      address: o.pickup_address,
      locality: o.locality,
      lat: o.pickup_lat,
      lng: o.pickup_lng,
      windowStart: o.window_start,
      windowEnd: o.window_end,
      windowStartMin: timeToMin(o.window_start),
      windowEndMin: timeToMin(o.window_end),
    });
    nodes.push({
      stopType: 'delivery',
      orderId: o.id,
      businessId: o.business_id,
      businessName: o.business_name,
      address: o.delivery_address,
      locality: o.locality,
      lat: o.delivery_lat,
      lng: o.delivery_lng,
      windowStart: o.window_start,
      windowEnd: o.window_end,
      windowStartMin: timeToMin(o.window_start),
      windowEndMin: timeToMin(o.window_end),
    });
  }
  return nodes;
}

function checkPrecedence(sequence: StopNode[]): boolean {
  const pickupIdx = new Map<string, number>();
  for (let i = 0; i < sequence.length; i++) {
    const s = sequence[i];
    if (s.stopType === 'pickup') {
      pickupIdx.set(s.orderId, i);
    } else {
      const pIdx = pickupIdx.get(s.orderId);
      if (pIdx === undefined || pIdx > i) return false;
    }
  }
  return true;
}

function evaluateSequence(
  sequence: StopNode[],
  config: SustainabilityConfig,
  maxDurationMin: number
): {
  totalDistanceKm: number;
  durationMin: number;
  windowViolations: string[];
  stops: OptimisedStop[];
} {
  if (sequence.length === 0) {
    return { totalDistanceKm: 0, durationMin: 0, windowViolations: [], stops: [] };
  }

  const startMin = Math.min(...sequence.map((s) => s.windowStartMin));
  let currentMin = startMin;
  let totalDist = 0;
  const windowViolations: string[] = [];
  const resultStops: OptimisedStop[] = [];
  const speed = Math.max(8, config.urban_speed_kmph);

  for (let i = 0; i < sequence.length; i++) {
    const curr = sequence[i];
    let legDist = 0;
    if (i > 0) {
      const prev = sequence[i - 1];
      legDist = roadDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng, config.road_tortuosity_factor);
      totalDist += legDist;
      const travelMin = (legDist / speed) * 60;
      currentMin += travelMin;
    }

    // If arriving early at a stop before its window opens, wait until windowStartMin
    if (currentMin < curr.windowStartMin) {
      currentMin = curr.windowStartMin;
    }

    const arrivalMin = currentMin;
    const violated = arrivalMin > curr.windowEndMin;
    if (violated) {
      windowViolations.push(
        `Stop #${i + 1} (${curr.stopType} at ${curr.locality}) arrives at ${minToTime(arrivalMin)}, missing ${curr.windowEnd} window`
      );
    }

    resultStops.push({
      ...curr,
      stopSequence: i + 1,
      estimatedArrivalMin: round2(arrivalMin - startMin),
      estimatedArrivalTime: minToTime(arrivalMin),
      legDistanceKm: round2(legDist),
      windowViolated: violated,
    });

    // Dwell time: 0 min if co-located with previous stop, else 3.5 min
    const dwell = i > 0 && legDist < 0.02 ? 0.5 : 3.5;
    currentMin += dwell;
  }

  const durationMin = Math.max(0, currentMin - startMin);
  return {
    totalDistanceKm: round2(totalDist),
    durationMin: round2(durationMin),
    windowViolations,
    stops: resultStops,
  };
}

export function optimiseRoutePlan(
  orders: OrderForLogistics[],
  vehicle: VehicleSpec,
  config: SustainabilityConfig,
  maxDurationMin = 120
): RouteOptimisationResult {
  const totalWeightKg = round2(orders.reduce((s, o) => s + o.package_weight_kg, 0));
  const totalVolumeL = round2(orders.reduce((s, o) => s + o.package_volume_l, 0));

  if (orders.length === 0) {
    return {
      algorithmUsed: 'nearest_neighbour_2opt_heuristic',
      algorithmLabel: 'Nearest Neighbour Baseline + 2 Opt Local Search Heuristic',
      isFeasible: false,
      infeasibilityReason: 'No orders supplied for route optimisation.',
      suggestedAlternative: 'Select at least one order from the delivery pool.',
      totalDistanceKm: 0,
      estimatedDurationMin: 0,
      maxDurationMin,
      totalWeightKg: 0,
      totalVolumeL: 0,
      stops: [],
    };
  }

  const nodes = buildStopNodes(orders);

  // Step 1: Nearest-Neighbour heuristic respecting pickup-before-delivery precedence
  const unvisited = [...nodes];
  const pickedOrderIds = new Set<string>();
  const sequence: StopNode[] = [];

  // Start at earliest-window pickup
  let firstIdx = 0;
  let earliestPickupMin = Infinity;
  unvisited.forEach((n, idx) => {
    if (n.stopType === 'pickup' && n.windowStartMin < earliestPickupMin) {
      earliestPickupMin = n.windowStartMin;
      firstIdx = idx;
    }
  });

  const first = unvisited.splice(firstIdx, 1)[0];
  sequence.push(first);
  pickedOrderIds.add(first.orderId);

  while (unvisited.length > 0) {
    const last = sequence[sequence.length - 1];
    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < unvisited.length; i++) {
      const cand = unvisited[i];
      if (cand.stopType === 'delivery' && !pickedOrderIds.has(cand.orderId)) {
        continue; // Enforce pickup before delivery
      }
      const dist = roadDistanceKm(last.lat, last.lng, cand.lat, cand.lng, config.road_tortuosity_factor);
      // Slight priority weight for co-located pickups & tighter deadlines
      const urgencyPenalty = cand.windowEndMin * 0.002;
      const score = dist + urgencyPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const chosen = unvisited.splice(bestIdx, 1)[0];
    sequence.push(chosen);
    if (chosen.stopType === 'pickup') {
      pickedOrderIds.add(chosen.orderId);
    }
  }

  // Step 2: 2-Opt local search improvement preserving precedence & time windows
  let bestSeq = sequence;
  let bestEval = evaluateSequence(bestSeq, config, maxDurationMin);

  let improved = true;
  let iterations = 0;
  while (improved && iterations < 50) {
    improved = false;
    iterations++;
    for (let i = 1; i < bestSeq.length - 1; i++) {
      for (let j = i + 1; j < bestSeq.length; j++) {
        const candidate = [
          ...bestSeq.slice(0, i),
          ...bestSeq.slice(i, j + 1).reverse(),
          ...bestSeq.slice(j + 1),
        ];
        if (!checkPrecedence(candidate)) continue;
        const candEval = evaluateSequence(candidate, config, maxDurationMin);
        const improvesDistance = candEval.totalDistanceKm < bestEval.totalDistanceKm - 0.02;
        const preservesOrFixesWindows =
          candEval.windowViolations.length <= bestEval.windowViolations.length;
        if (improvesDistance && preservesOrFixesWindows) {
          bestSeq = candidate;
          bestEval = candEval;
          improved = true;
        }
      }
    }
  }

  // Step 3: Strict Feasibility Verification (never claim an impossible route is feasible)
  const reasons: string[] = [];
  const alternatives: string[] = [];

  if (totalWeightKg > vehicle.max_weight_kg) {
    reasons.push(
      `Cargo weight (${totalWeightKg.toFixed(1)} kg) exceeds ${vehicle.label} payload limit (${vehicle.max_weight_kg.toFixed(1)} kg).`
    );
    alternatives.push('Assign a higher capacity Electric Three Wheeler or CNG Mini Van, or split into two smaller runs.');
  }
  if (totalVolumeL > vehicle.max_volume_l) {
    reasons.push(
      `Cargo volume (${totalVolumeL.toFixed(1)} L) exceeds ${vehicle.label} compartment volume (${vehicle.max_volume_l.toFixed(1)} L).`
    );
    alternatives.push('Select a larger cargo compartment vehicle or remove bulky orders.');
  }
  if (bestEval.windowViolations.length > 0) {
    reasons.push(bestEval.windowViolations[0]);
    alternatives.push('Split mismatched time windows into morning and afternoon routes, or dispatch an express rider.');
  }
  if (bestEval.durationMin > maxDurationMin) {
    reasons.push(
      `Estimated route duration (${Math.round(bestEval.durationMin)} min) exceeds maximum allowed shift duration (${maxDurationMin} min).`
    );
    alternatives.push('Split the cluster by locality (e.g. separate Vartak Nagar from Naupada) or increase max duration limit.');
  }

  const isFeasible = reasons.length === 0;

  return {
    algorithmUsed: 'nearest_neighbour_2opt_heuristic',
    algorithmLabel: 'Nearest Neighbour Baseline + 2 Opt Local Search Heuristic',
    isFeasible,
    infeasibilityReason: isFeasible ? null : reasons.join(' '),
    suggestedAlternative: isFeasible ? null : alternatives.join(' '),
    totalDistanceKm: bestEval.totalDistanceKm,
    estimatedDurationMin: Math.round(bestEval.durationMin),
    maxDurationMin,
    totalWeightKg,
    totalVolumeL,
    stops: bestEval.stops,
  };
}

export function computeSoloBaselineForBusiness(
  bizOrders: OrderForLogistics[],
  config: SustainabilityConfig
): { distanceKm: number; costInr: number; vehicleType: 'two_wheeler' | 'mini_van' } {
  const totalWeight = bizOrders.reduce((s, o) => s + o.package_weight_kg, 0);
  const useVan = totalWeight > 35;
  const soloVehicle: VehicleSpec = useVan
    ? {
        id: 'solo-van',
        label: 'Solo Mini Van',
        vehicle_type: 'mini_van',
        max_weight_kg: 450,
        max_volume_l: 1400,
        fuel_type: 'cng',
        fuel_consumption_per_km: config.cng_kg_per_km,
        emission_factor_kg_per_unit: config.cng_co2_kg_per_kg,
        cost_per_km_inr: 11.0,
        base_dispatch_cost_inr: 80,
      }
    : {
        id: 'solo-2w',
        label: 'Solo Petrol Two Wheeler',
        vehicle_type: 'two_wheeler',
        max_weight_kg: 35,
        max_volume_l: 95,
        fuel_type: 'petrol',
        fuel_consumption_per_km: config.solo_petrol_l_per_km,
        emission_factor_kg_per_unit: config.petrol_co2_kg_per_l,
        cost_per_km_inr: 6.2,
        base_dispatch_cost_inr: 35,
      };

  const res = optimiseRoutePlan(bizOrders, soloVehicle, config, 180);
  const stopHandling = bizOrders.length * 2 * 12;
  const cost = round2(soloVehicle.base_dispatch_cost_inr + res.totalDistanceKm * soloVehicle.cost_per_km_inr + stopHandling);
  return {
    distanceKm: res.totalDistanceKm,
    costInr: cost,
    vehicleType: useVan ? 'mini_van' : 'two_wheeler',
  };
}

export function calculateCostAllocations(
  orders: OrderForLogistics[],
  sharedDistanceKm: number,
  vehicle: VehicleSpec,
  config: SustainabilityConfig
): {
  totalSharedCostInr: number;
  baselineTotalCostInr: number;
  baselineTotalDistanceKm: number;
  shares: BusinessCostShare[];
} {
  const byBusiness = new Map<string, OrderForLogistics[]>();
  for (const o of orders) {
    const arr = byBusiness.get(o.business_id) || [];
    arr.push(o);
    byBusiness.set(o.business_id, arr);
  }

  const totalStops = orders.length * 2;
  const totalSharedCostInr = round2(
    vehicle.base_dispatch_cost_inr + sharedDistanceKm * vehicle.cost_per_km_inr + totalStops * 12
  );

  const bizIds = Array.from(byBusiness.keys());
  const n = bizIds.length;
  if (n === 0) {
    return { totalSharedCostInr: 0, baselineTotalCostInr: 0, baselineTotalDistanceKm: 0, shares: [] };
  }

  const minFloor = round2(Math.min(config.minimum_share_charge_inr, totalSharedCostInr / n));
  const poolAfterFloors = Math.max(0, round2(totalSharedCostInr - minFloor * n));

  const rawRows: Array<{
    businessId: string;
    businessName: string;
    stopCount: number;
    orderCount: number;
    marginalDistanceKm: number;
    soloDistanceKm: number;
    soloCostInr: number;
  }> = [];

  for (const bizId of bizIds) {
    const bizOrders = byBusiness.get(bizId)!;
    const solo = computeSoloBaselineForBusiness(bizOrders, config);

    let marginal = sharedDistanceKm;
    if (n > 1) {
      const remainingOrders = orders.filter((o) => o.business_id !== bizId);
      const withoutBiz = optimiseRoutePlan(remainingOrders, vehicle, config, 240);
      marginal = Math.max(0.25, round2(sharedDistanceKm - withoutBiz.totalDistanceKm));
    }

    rawRows.push({
      businessId: bizId,
      businessName: bizOrders[0].business_name,
      stopCount: bizOrders.length * 2,
      orderCount: bizOrders.length,
      marginalDistanceKm: marginal,
      soloDistanceKm: solo.distanceKm,
      soloCostInr: solo.costInr,
    });
  }

  const totalMarginal = rawRows.reduce((s, r) => s + r.marginalDistanceKm, 0) || 1;

  const shares: BusinessCostShare[] = rawRows.map((r) => {
    const variablePart = round2((r.marginalDistanceKm / totalMarginal) * poolAfterFloors);
    const allocated = round2(minFloor + variablePart);
    return {
      businessId: r.businessId,
      businessName: r.businessName,
      stopCount: r.stopCount,
      orderCount: r.orderCount,
      marginalDistanceKm: r.marginalDistanceKm,
      minimumChargeInr: minFloor,
      allocatedCostInr: allocated,
      individualBaselineCostInr: r.soloCostInr,
      individualBaselineDistanceKm: r.soloDistanceKm,
      savingsInr: round2(r.soloCostInr - allocated),
    };
  });

  // Exact paisa reconciliation so allocated costs sum strictly to totalSharedCostInr
  const currentSum = round2(shares.reduce((s, x) => s + x.allocatedCostInr, 0));
  const diff = round2(totalSharedCostInr - currentSum);
  if (Math.abs(diff) > 0 && shares.length > 0) {
    let largestIdx = 0;
    for (let i = 1; i < shares.length; i++) {
      if (shares[i].allocatedCostInr > shares[largestIdx].allocatedCostInr) {
        largestIdx = i;
      }
    }
    shares[largestIdx].allocatedCostInr = round2(shares[largestIdx].allocatedCostInr + diff);
    shares[largestIdx].savingsInr = round2(
      shares[largestIdx].individualBaselineCostInr - shares[largestIdx].allocatedCostInr
    );
  }

  const baselineTotalCostInr = round2(shares.reduce((s, x) => s + x.individualBaselineCostInr, 0));
  const baselineTotalDistanceKm = round2(shares.reduce((s, x) => s + x.individualBaselineDistanceKm, 0));

  return {
    totalSharedCostInr,
    baselineTotalCostInr,
    baselineTotalDistanceKm,
    shares,
  };
}

export function calculateImpactMetrics(
  orders: OrderForLogistics[],
  sharedDistanceKm: number,
  vehicle: VehicleSpec,
  config: SustainabilityConfig
): ImpactCalculation {
  const byBusiness = new Map<string, OrderForLogistics[]>();
  for (const o of orders) {
    const arr = byBusiness.get(o.business_id) || [];
    arr.push(o);
    byBusiness.set(o.business_id, arr);
  }

  let baselineDistanceKm = 0;
  let baselineFuelLitres = 0;
  let baselineCo2Kg = 0;

  for (const bizOrders of byBusiness.values()) {
    const solo = computeSoloBaselineForBusiness(bizOrders, config);
    baselineDistanceKm += solo.distanceKm;
    if (solo.vehicleType === 'mini_van') {
      const cngKg = solo.distanceKm * config.cng_kg_per_km;
      baselineCo2Kg += cngKg * config.cng_co2_kg_per_kg;
      baselineFuelLitres += solo.distanceKm * config.solo_petrol_l_per_km;
    } else {
      const petrolL = solo.distanceKm * config.solo_petrol_l_per_km;
      baselineFuelLitres += petrolL;
      baselineCo2Kg += petrolL * config.petrol_co2_kg_per_l;
    }
  }

  let sharedFuelLitres = 0;
  let sharedCo2Kg = 0;
  if (vehicle.fuel_type === 'electric') {
    const kwh = sharedDistanceKm * config.electric_kwh_per_km;
    sharedCo2Kg = kwh * config.india_grid_co2_kg_per_kwh;
    sharedFuelLitres = 0;
  } else if (vehicle.fuel_type === 'cng') {
    const cngKg = sharedDistanceKm * config.cng_kg_per_km;
    sharedCo2Kg = cngKg * config.cng_co2_kg_per_kg;
    sharedFuelLitres = 0;
  } else {
    sharedFuelLitres = sharedDistanceKm * vehicle.fuel_consumption_per_km;
    sharedCo2Kg = sharedFuelLitres * vehicle.emission_factor_kg_per_unit;
  }

  const distanceSavedKm = round2(baselineDistanceKm - sharedDistanceKm);
  const fuelSavedLitres = round3(baselineFuelLitres - sharedFuelLitres);
  const co2AvoidedKg = round3(baselineCo2Kg - sharedCo2Kg);

  return {
    baselineDistanceKm: round2(baselineDistanceKm),
    sharedDistanceKm: round2(sharedDistanceKm),
    distanceSavedKm,
    fuelSavedLitres,
    baselineCo2Kg: round3(baselineCo2Kg),
    sharedCo2Kg: round3(sharedCo2Kg),
    co2AvoidedKg,
    assumptionsSummary:
      vehicle.fuel_type === 'electric'
        ? `Solo baseline assumes petrol two wheelers (${config.solo_petrol_l_per_km} L/km, ${config.petrol_co2_kg_per_l} kg CO2/L). Shared route uses ${vehicle.label} (${config.electric_kwh_per_km} kWh/km, ${config.india_grid_co2_kg_per_kwh} kg CO2/kWh India CEA grid factor).`
        : `Solo baseline assumes petrol two wheelers (${config.solo_petrol_l_per_km} L/km, ${config.petrol_co2_kg_per_l} kg CO2/L). Shared route uses ${vehicle.label} (${vehicle.fuel_consumption_per_km} unit/km, ${vehicle.emission_factor_kg_per_unit} kg CO2/unit).`,
  };
}

export function findCompatiblePoolGroups(
  eligibleOrders: OrderForLogistics[],
  vehicles: VehicleSpec[],
  config: SustainabilityConfig
): CandidatePoolGroup[] {
  if (eligibleOrders.length < 2 || vehicles.length === 0) return [];

  // Default to largest eco-friendly active vehicle (prefer EV three wheeler)
  const evFirst = [...vehicles].sort((a, b) => {
    if (a.fuel_type === 'electric' && b.fuel_type !== 'electric') return -1;
    if (b.fuel_type === 'electric' && a.fuel_type !== 'electric') return 1;
    return b.max_weight_kg - a.max_weight_kg;
  });

  // Group eligible orders into time-compatible buckets (e.g. morning 07-13, afternoon 13-18, evening 18-23)
  const buckets = new Map<string, OrderForLogistics[]>();
  for (const o of eligibleOrders) {
    const startH = Math.floor(timeToMin(o.window_start) / 60);
    const slot = startH < 13 ? 'morning' : startH < 18 ? 'afternoon' : 'evening';
    const arr = buckets.get(slot) || [];
    arr.push(o);
    buckets.set(slot, arr);
  }

  const candidates: CandidatePoolGroup[] = [];

  for (const [slot, slotOrders] of buckets.entries()) {
    const distinctBusinesses = new Set(slotOrders.map((o) => o.business_id));
    if (distinctBusinesses.size < 2) continue;

    // Partition into spatial clusters if > 6 orders or > 4.5km apart
    const clusters: OrderForLogistics[][] = [];
    const remaining = [...slotOrders];

    while (remaining.length > 0) {
      const seed = remaining.shift()!;
      const cluster = [seed];
      for (let i = remaining.length - 1; i >= 0; i--) {
        const cand = remaining[i];
        const dist = roadDistanceKm(
          seed.delivery_lat,
          seed.delivery_lng,
          cand.delivery_lat,
          cand.delivery_lng,
          config.road_tortuosity_factor
        );
        const timeSpan = Math.max(timeToMin(cand.window_end), timeToMin(seed.window_end)) -
          Math.min(timeToMin(cand.window_start), timeToMin(seed.window_start));
        if (dist <= 4.8 && timeSpan <= 180 && cluster.length < 8) {
          cluster.push(cand);
          remaining.splice(i, 1);
        }
      }
      clusters.push(cluster);
    }

    clusters.forEach((clusterOrders, idx) => {
      const bizSet = new Set(clusterOrders.map((o) => o.business_id));
      if (bizSet.size < 2) return;

      const totalWeight = round2(clusterOrders.reduce((s, o) => s + o.package_weight_kg, 0));
      const totalVolume = round2(clusterOrders.reduce((s, o) => s + o.package_volume_l, 0));

      // Pick best fitting vehicle (prefer electric)
      const suitableVehicle =
        evFirst.find((v) => v.max_weight_kg >= totalWeight && v.max_volume_l >= totalVolume) ||
        evFirst[0];

      const opt = optimiseRoutePlan(clusterOrders, suitableVehicle, config, 120);
      const cost = calculateCostAllocations(clusterOrders, opt.totalDistanceKm, suitableVehicle, config);

      const localities = Array.from(new Set(clusterOrders.map((o) => o.locality)));
      const bizMap = new Map<string, { id: string; name: string; orderCount: number }>();
      for (const o of clusterOrders) {
        const cur = bizMap.get(o.business_id) || { id: o.business_id, name: o.business_name, orderCount: 0 };
        cur.orderCount++;
        bizMap.set(o.business_id, cur);
      }

      const categories = new Set(clusterOrders.map((o) => o.package_category));
      const hasBakeryAndHousehold = categories.has('fresh_bakery') && categories.has('household');
      const compatNote = hasBakeryAndHousehold
        ? 'Separate insulated crate partition required between fresh bakery and household goods.'
        : 'All package categories compatible for shared compartment loading.';

      const distanceSavedKm = round2(cost.baselineTotalDistanceKm - opt.totalDistanceKm);
      const estimatedSavingsInr = round2(cost.baselineTotalCostInr - cost.totalSharedCostInr);
      const pctSaved = cost.baselineTotalDistanceKm > 0
        ? Math.round((distanceSavedKm / cost.baselineTotalDistanceKm) * 100)
        : 0;
      const compatibilityScore = Math.max(
        50,
        Math.min(99, 72 + Math.min(20, Math.max(0, pctSaved)) + (opt.isFeasible ? 6 : -25))
      );

      const slotTitle = slot.charAt(0).toUpperCase() + slot.slice(1);
      candidates.push({
        candidateKey: `${slot}-${idx + 1}`,
        title: `${slotTitle} Shared Corridor: ${localities.slice(0, 3).join(' & ')}`,
        localityCluster: localities.join(' · '),
        orderIds: clusterOrders.map((o) => o.id),
        businesses: Array.from(bizMap.values()),
        totalOrders: clusterOrders.length,
        totalWeightKg: totalWeight,
        totalVolumeL: totalVolume,
        baselineDistanceKm: cost.baselineTotalDistanceKm,
        sharedDistanceKm: opt.totalDistanceKm,
        distanceSavedKm,
        estimatedDurationMin: opt.estimatedDurationMin,
        totalSharedCostInr: cost.totalSharedCostInr,
        baselineTotalCostInr: cost.baselineTotalCostInr,
        estimatedSavingsInr,
        compatibilityScore,
        packageCompatibilityNote: compatNote,
        recommendedVehicleId: suitableVehicle.id,
        recommendedVehicleLabel: suitableVehicle.label,
        isFeasible: opt.isFeasible,
        constraintNotes: opt.isFeasible
          ? `${compatNote} Time windows and capacity verified (${totalWeight} kg / ${suitableVehicle.max_weight_kg} kg).`
          : `${opt.infeasibilityReason || ''} ${opt.suggestedAlternative || ''}`.trim(),
      });
    });
  }

  return candidates.sort((a, b) => b.compatibilityScore - a.compatibilityScore);
}
