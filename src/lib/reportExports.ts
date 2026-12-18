import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface BusinessExpenseRow {
  id: string;
  name: string;
  category: string;
  locality: string;
  total_orders: number;
  delivered_orders: number;
  pool_count: number;
  total_stops: number;
  total_marginal_km: number;
  total_shared_cost_inr: number;
  total_baseline_cost_inr: number;
  total_savings_inr: number;
}

export interface ExpenseLineItemRow {
  id: string;
  month: string;
  group_code: string;
  pool_title: string;
  pool_status: string;
  business_id: string;
  business_name: string;
  stop_count: number;
  marginal_distance_km: number;
  minimum_charge_inr: number;
  allocated_cost_inr: number;
  individual_baseline_cost_inr: number;
  savings_inr: number;
  created_at: string;
}

export interface RoutePerformanceRow {
  route_code: string;
  group_code: string;
  title: string;
  vehicle_label: string;
  rider_name: string | null;
  status: string;
  baseline_distance_km: number;
  shared_distance_km: number;
  distance_saved_km: number;
  estimated_duration_min: number;
  total_weight_kg: number;
}

export interface SustainabilityLedgerRow {
  id: string;
  record_type: string;
  data_source: string;
  baseline_distance_km: number;
  shared_distance_km: number;
  distance_saved_km: number;
  fuel_saved_litres: number;
  co2_avoided_kg: number;
  assumptions_summary?: string;
  recorded_at: string;
}

export interface SustainabilitySummaryBlock {
  actual: {
    count: number;
    baselineDistanceKm: number;
    sharedDistanceKm: number;
    distanceSavedKm: number;
    fuelSavedLitres: number;
    co2AvoidedKg: number;
  };
  estimated: {
    count: number;
    baselineDistanceKm: number;
    sharedDistanceKm: number;
    distanceSavedKm: number;
    fuelSavedLitres: number;
    co2AvoidedKg: number;
  };
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csvBody = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  // Prepend UTF-8 BOM so Excel opens INR symbols and Unicode cleanly
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function addPdfHeader(doc: jsPDF, title: string, subtitle: string, generatedAt: string) {
  doc.setFillColor(20, 83, 45);
  doc.rect(14, 12, 182, 2, 'F');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 14, 22);
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 14, 28);
  doc.text(`Generated: ${new Date(generatedAt).toLocaleString()}`, 14, 33);
}

function getFinalY(doc: jsPDF, fallback = 42): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

export function exportMonthlyBusinessExpenseCsv(
  periodLabel: string,
  businessReport: BusinessExpenseRow[],
  lineItems: ExpenseLineItemRow[]
) {
  const slug = periodLabel === 'all' ? 'all-months' : periodLabel;
  const headers = [
    'Period',
    'Business',
    'Category',
    'Locality',
    'Total Orders',
    'Delivered Orders',
    'Shared Pools',
    'Allocated Stops',
    'Marginal Distance (km)',
    'Shared Cost (INR)',
    'Solo Baseline Cost (INR)',
    'Net Savings (INR)',
  ];

  const rows: Array<Array<string | number>> = businessReport.map((b) => [
    periodLabel === 'all' ? 'All Months' : periodLabel,
    b.name,
    b.category,
    b.locality,
    b.total_orders,
    b.delivered_orders,
    b.pool_count,
    b.total_stops,
    b.total_marginal_km.toFixed(2),
    b.total_shared_cost_inr.toFixed(2),
    b.total_baseline_cost_inr.toFixed(2),
    b.total_savings_inr.toFixed(2),
  ]);

  if (lineItems.length > 0) {
    rows.push([]);
    rows.push(['Pool Breakdown', 'Month', 'Pool Code', 'Pool Title', 'Status', 'Business', 'Stops', 'Marginal km', 'Min Floor INR', 'Allocated INR', 'Baseline INR', 'Savings INR']);
    for (const item of lineItems) {
      rows.push([
        'Pool Allocation',
        item.month,
        item.group_code,
        item.pool_title,
        item.pool_status,
        item.business_name,
        item.stop_count,
        item.marginal_distance_km.toFixed(2),
        item.minimum_charge_inr.toFixed(2),
        item.allocated_cost_inr.toFixed(2),
        item.individual_baseline_cost_inr.toFixed(2),
        item.savings_inr.toFixed(2),
      ]);
    }
  }

  downloadCsv(`ecoroute-monthly-business-expenses-${slug}.csv`, headers, rows);
}

export function exportMonthlyBusinessExpensePdf(
  periodLabel: string,
  generatedAt: string,
  businessReport: BusinessExpenseRow[],
  lineItems: ExpenseLineItemRow[]
) {
  const slug = periodLabel === 'all' ? 'all-months' : periodLabel;
  const periodTitle = periodLabel === 'all' ? 'All Recorded Months' : periodLabel;
  const doc = new jsPDF();

  addPdfHeader(
    doc,
    'EcoRoute Mumbai — Monthly Business Expense Report',
    `Reporting Period: ${periodTitle} | Region: Thane West, Maharashtra`,
    generatedAt
  );

  const totalShared = businessReport.reduce((s, b) => s + b.total_shared_cost_inr, 0);
  const totalBaseline = businessReport.reduce((s, b) => s + b.total_baseline_cost_inr, 0);
  const totalSavings = businessReport.reduce((s, b) => s + b.total_savings_inr, 0);
  const pct = totalBaseline > 0 ? ((totalSavings / totalBaseline) * 100).toFixed(1) : '0.0';

  autoTable(doc, {
    startY: 39,
    head: [['Summary Metric', 'Value']],
    body: [
      ['Total Shared Delivery Expense', `INR ${totalShared.toFixed(2)}`],
      ['Total Solo Baseline Estimate', `INR ${totalBaseline.toFixed(2)}`],
      ['Net Combined Savings', `INR ${totalSavings.toFixed(2)} (${pct}%)`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 9 },
  });

  autoTable(doc, {
    startY: getFinalY(doc, 72) + 8,
    head: [['Business', 'Locality', 'Orders', 'Pools', 'Marginal km', 'Shared INR', 'Solo INR', 'Savings INR']],
    body: businessReport.map((b) => [
      b.name,
      b.locality,
      b.total_orders,
      b.pool_count,
      b.total_marginal_km.toFixed(2),
      b.total_shared_cost_inr.toFixed(2),
      b.total_baseline_cost_inr.toFixed(2),
      b.total_savings_inr.toFixed(2),
    ]),
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 8.5 },
  });

  if (lineItems.length > 0) {
    autoTable(doc, {
      startY: getFinalY(doc, 120) + 10,
      head: [['Month', 'Pool', 'Business', 'Stops', 'Floor INR', 'Allocated INR', 'Baseline INR', 'Savings INR']],
      body: lineItems.map((l) => [
        l.month,
        l.group_code,
        l.business_name,
        l.stop_count,
        l.minimum_charge_inr.toFixed(2),
        l.allocated_cost_inr.toFixed(2),
        l.individual_baseline_cost_inr.toFixed(2),
        l.savings_inr.toFixed(2),
      ]),
      headStyles: { fillColor: [13, 148, 136] },
      styles: { fontSize: 8 },
    });
  }

  doc.save(`ecoroute-monthly-business-expenses-${slug}.pdf`);
}

export function exportSustainabilityImpactCsv(
  periodLabel: string,
  records: SustainabilityLedgerRow[],
  dataSources: string[]
) {
  const slug = periodLabel === 'all' ? 'all-months' : periodLabel;
  const headers = [
    'Classification',
    'Data Source',
    'Solo Baseline Distance (km)',
    'Shared Route Distance (km)',
    'Distance Saved (km)',
    'Estimated Fuel Saved (L)',
    'Estimated CO2 Avoided (kg)',
    'Recorded At',
    'Assumptions',
  ];

  const rows: Array<Array<string | number>> = records.map((r) => [
    r.record_type === 'actual_completed' ? 'Actual Completed' : 'Estimated Proposed',
    r.data_source,
    r.baseline_distance_km.toFixed(2),
    r.shared_distance_km.toFixed(2),
    r.distance_saved_km.toFixed(2),
    r.fuel_saved_litres.toFixed(3),
    r.co2_avoided_kg.toFixed(3),
    r.recorded_at,
    r.assumptions_summary || '',
  ]);

  if (dataSources.length > 0) {
    rows.push([]);
    rows.push(['Documented Data Sources', ...dataSources]);
  }

  downloadCsv(`ecoroute-sustainability-impact-${slug}.csv`, headers, rows);
}

export function exportSustainabilityImpactPdf(
  periodLabel: string,
  generatedAt: string,
  summary: SustainabilitySummaryBlock,
  records: SustainabilityLedgerRow[],
  dataSources: string[]
) {
  const slug = periodLabel === 'all' ? 'all-months' : periodLabel;
  const periodTitle = periodLabel === 'all' ? 'All Recorded Months' : periodLabel;
  const doc = new jsPDF();

  addPdfHeader(
    doc,
    'EcoRoute Mumbai — Sustainability Impact Report',
    `Period: ${periodTitle} | Distinguishes actual completed runs from estimated proposals`,
    generatedAt
  );

  autoTable(doc, {
    startY: 39,
    head: [['Category', 'Trips / Pools', 'Solo Baseline (km)', 'Shared (km)', 'Saved (km)', 'Fuel Avoided (L)', 'CO2 Avoided (kg)']],
    body: [
      [
        'Actual Completed Trips',
        summary.actual.count,
        summary.actual.baselineDistanceKm.toFixed(2),
        summary.actual.sharedDistanceKm.toFixed(2),
        summary.actual.distanceSavedKm.toFixed(2),
        summary.actual.fuelSavedLitres.toFixed(3),
        summary.actual.co2AvoidedKg.toFixed(3),
      ],
      [
        'Proposed Pools (Estimated)',
        summary.estimated.count,
        summary.estimated.baselineDistanceKm.toFixed(2),
        summary.estimated.sharedDistanceKm.toFixed(2),
        summary.estimated.distanceSavedKm.toFixed(2),
        summary.estimated.fuelSavedLitres.toFixed(3),
        summary.estimated.co2AvoidedKg.toFixed(3),
      ],
    ],
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 8.5 },
  });

  autoTable(doc, {
    startY: getFinalY(doc, 76) + 8,
    head: [['Type', 'Source', 'Baseline km', 'Shared km', 'Saved km', 'Fuel L', 'CO2 kg', 'Date']],
    body: records.map((s) => [
      s.record_type === 'actual_completed' ? 'Actual' : 'Estimated',
      s.data_source,
      s.baseline_distance_km.toFixed(2),
      s.shared_distance_km.toFixed(2),
      s.distance_saved_km.toFixed(2),
      s.fuel_saved_litres.toFixed(3),
      s.co2_avoided_kg.toFixed(3),
      new Date(s.recorded_at).toLocaleDateString(),
    ]),
    headStyles: { fillColor: [13, 148, 136] },
    styles: { fontSize: 8 },
  });

  const yAfterTable = getFinalY(doc, 130) + 10;
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Model Assumptions & Reference Data Sources (Estimates Only)', 14, yAfterTable);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  dataSources.forEach((src, i) => {
    doc.text(`- ${src}`, 14, yAfterTable + 6 + i * 5);
  });

  doc.save(`ecoroute-sustainability-impact-${slug}.pdf`);
}

export function exportFullExecutivePdf(
  periodLabel: string,
  generatedAt: string,
  businessReport: BusinessExpenseRow[],
  routePerformanceReport: RoutePerformanceRow[],
  sustainabilityReport: SustainabilityLedgerRow[]
) {
  const slug = periodLabel === 'all' ? 'all-months' : periodLabel;
  const periodTitle = periodLabel === 'all' ? 'All Recorded Months' : periodLabel;
  const doc = new jsPDF();

  addPdfHeader(
    doc,
    'EcoRoute Mumbai — Comprehensive Logistics & Impact Report',
    `Reporting Period: ${periodTitle} | Region: Thane West, Maharashtra`,
    generatedAt
  );

  autoTable(doc, {
    startY: 39,
    head: [['Business', 'Locality', 'Orders', 'Delivered', 'Shared INR', 'Solo INR', 'Savings INR']],
    body: businessReport.map((b) => [
      b.name,
      b.locality,
      b.total_orders,
      b.delivered_orders,
      b.total_shared_cost_inr.toFixed(2),
      b.total_baseline_cost_inr.toFixed(2),
      b.total_savings_inr.toFixed(2),
    ]),
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 8.5 },
  });

  autoTable(doc, {
    startY: getFinalY(doc, 85) + 8,
    head: [['Route', 'Vehicle', 'Status', 'Solo km', 'Shared km', 'Saved km']],
    body: routePerformanceReport.map((r) => [
      r.route_code,
      r.vehicle_label,
      r.status,
      r.baseline_distance_km.toFixed(2),
      r.shared_distance_km.toFixed(2),
      r.distance_saved_km.toFixed(2),
    ]),
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 8.5 },
  });

  autoTable(doc, {
    startY: getFinalY(doc, 140) + 8,
    head: [['Type', 'Source', 'Saved km', 'Fuel L', 'CO2 kg']],
    body: sustainabilityReport.map((s) => [
      s.record_type === 'actual_completed' ? 'Actual' : 'Estimated',
      s.data_source,
      s.distance_saved_km.toFixed(2),
      s.fuel_saved_litres.toFixed(3),
      s.co2_avoided_kg.toFixed(3),
    ]),
    headStyles: { fillColor: [13, 148, 136] },
    styles: { fontSize: 8.5 },
  });

  doc.save(`ecoroute-mumbai-full-report-${slug}.pdf`);
}
