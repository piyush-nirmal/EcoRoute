import { useEffect, useState } from 'react';
import { DownloadSimple, FilePdf } from '@phosphor-icons/react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatStatusLabel } from '../lib/formatters';
import {
  downloadCsv,
  exportFullExecutivePdf,
  exportMonthlyBusinessExpenseCsv,
  exportMonthlyBusinessExpensePdf,
  exportSustainabilityImpactCsv,
  exportSustainabilityImpactPdf,
  type BusinessExpenseRow,
  type ExpenseLineItemRow,
  type RoutePerformanceRow,
  type SustainabilityLedgerRow,
  type SustainabilitySummaryBlock,
} from '../lib/reportExports';
import {
  exportMcaActivityReportPdf,
  exportMcaPptSummaryPdf,
  type McaStudentDetails,
} from '../lib/mcaReportExports';

interface ReportPayload {
  generatedAt: string;
  selectedMonth: string;
  availableMonths: string[];
  businessReport: BusinessExpenseRow[];
  expenseLineItems: ExpenseLineItemRow[];
  routePerformanceReport: RoutePerformanceRow[];
  sustainabilityReport: SustainabilityLedgerRow[];
  sustainabilitySummary: SustainabilitySummaryBlock;
  dataSources: string[];
}

export function ReportsPage() {
  const { token } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [tab, setTab] = useState<'expenses' | 'sustainability' | 'routes' | 'mca_nep'>('expenses');
  const [mcaDetails, setMcaDetails] = useState<McaStudentDetails>({
    studentName: 'Piyush Nirmal',
    rollNumber: 'MCA-SEM1-2026',
    instituteName: 'Department of MCA, K. J. Somaiya Institute of Management',
    mentorName: 'Faculty Mentor',
    academicYear: '2026-27',
    activityDates: 'Nov - Dec 2026',
    totalHours: '30 Hours',
  });
  const [data, setData] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    const query = selectedMonth !== 'all' ? `?month=${encodeURIComponent(selectedMonth)}` : '';
    apiRequest<ReportPayload>(`/api/reports/summary${query}`, { token })
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to generate reports.'))
      .finally(() => setLoading(false));
  }, [token, selectedMonth]);

  const totalSharedCost = data
    ? data.businessReport.reduce((s, b) => s + b.total_shared_cost_inr, 0)
    : 0;
  const totalBaselineCost = data
    ? data.businessReport.reduce((s, b) => s + b.total_baseline_cost_inr, 0)
    : 0;
  const totalSavings = data
    ? data.businessReport.reduce((s, b) => s + b.total_savings_inr, 0)
    : 0;

  return (
    <AppShell
      title="Reports & PPT"
      subtitle="Monthly shop bills, fuel & CO2 savings, and MCA Report / PPT PDF downloads"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter report month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white body-5 text-slate-800"
          >
            <option value="all">All months</option>
            {(data?.availableMonths || []).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {data && (
            <button
              type="button"
              onClick={() => {
                exportFullExecutivePdf(
                  selectedMonth,
                  data.generatedAt,
                  data.businessReport,
                  data.routePerformanceReport,
                  data.sustainabilityReport
                );
                setNotice('Downloaded full summary PDF.');
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <DownloadSimple size={15} weight="bold" />
              <span>Download full PDF</span>
            </button>
          )}
        </div>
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

      {/* Segmented View Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('expenses')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'expenses' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Shop Bills
        </button>
        <button
          type="button"
          onClick={() => setTab('sustainability')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'sustainability' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Green Impact
        </button>
        <button
          type="button"
          onClick={() => setTab('routes')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'routes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Trip Summary
        </button>
        <button
          type="button"
          onClick={() => setTab('mca_nep')}
          className={`px-3.5 py-1.5 rounded-lg button-xsm transition-colors cursor-pointer ${
            tab === 'mca_nep' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          MCA Report & PPT
        </button>
      </div>

      {loading || !data ? (
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          {tab === 'expenses' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="title-2 text-slate-900">Monthly Shop Bills & Savings</h2>
                  <p className="caption-5 text-slate-500">
                    What each shop paid vs sending alone ({selectedMonth === 'all' ? 'All months' : selectedMonth})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      exportMonthlyBusinessExpenseCsv(selectedMonth, data.businessReport, data.expenseLineItems);
                      setNotice('Downloaded shop bills CSV.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <DownloadSimple size={14} />
                    <span>Download CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportMonthlyBusinessExpensePdf(
                        selectedMonth,
                        data.generatedAt,
                        data.businessReport,
                        data.expenseLineItems
                      );
                      setNotice('Downloaded shop bills PDF.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FilePdf size={14} />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3 px-4 caption-3 text-slate-600">Shop</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Area</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Orders</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Shared trips</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Extra km added</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Shared bill</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Cost if alone</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.businessReport.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 px-4 text-center body-6 text-slate-500">
                          No shop bills recorded for this month yet.
                        </td>
                      </tr>
                    ) : (
                      data.businessReport.map((b) => (
                        <tr key={b.id}>
                          <td className="py-3 px-4 body-4 text-slate-900">{b.name}</td>
                          <td className="py-3 px-4 caption-2 text-slate-600">{b.locality}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">
                            {b.total_orders} ({b.delivered_orders} del.)
                          </td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{b.pool_count}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{b.total_marginal_km.toFixed(2)} km</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">₹{b.total_shared_cost_inr.toFixed(2)}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">₹{b.total_baseline_cost_inr.toFixed(2)}</td>
                          <td className={`py-3 px-4 text-right font-mono body-4 tabular-nums ${b.total_savings_inr >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
                            ₹{b.total_savings_inr.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {data.businessReport.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200">
                        <td colSpan={5} className="py-3 px-4 caption-3 text-slate-700">Total</td>
                        <td className="py-3 px-4 text-right font-mono body-4 text-slate-900 tabular-nums">₹{totalSharedCost.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 text-slate-700 tabular-nums">₹{totalBaselineCost.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono body-4 text-[#14532D] tabular-nums">₹{totalSavings.toFixed(2)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}

          {tab === 'sustainability' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="title-2 text-slate-900">Fuel & CO2 Savings Report</h2>
                  <p className="caption-5 text-slate-500">
                    Finished trips separated from upcoming estimates
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      exportSustainabilityImpactCsv(selectedMonth, data.sustainabilityReport, data.dataSources);
                      setNotice('Downloaded green impact CSV.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <DownloadSimple size={14} />
                    <span>Download CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportSustainabilityImpactPdf(
                        selectedMonth,
                        data.generatedAt,
                        data.sustainabilitySummary,
                        data.sustainabilityReport,
                        data.dataSources
                      );
                      setNotice('Downloaded green impact PDF.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-xsm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FilePdf size={14} />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50">
                <div className="p-4">
                  <p className="caption-4 text-[#14532D]">Finished trips ({data.sustainabilitySummary.actual.count})</p>
                  <p className="body-4 text-slate-900 tabular-nums mt-1">
                    {data.sustainabilitySummary.actual.distanceSavedKm.toFixed(2)} km · {data.sustainabilitySummary.actual.fuelSavedLitres.toFixed(3)} L · {data.sustainabilitySummary.actual.co2AvoidedKg.toFixed(3)} kg CO2
                  </p>
                </div>
                <div className="p-4">
                  <p className="caption-4 text-[#0D9488]">Upcoming shared trips ({data.sustainabilitySummary.estimated.count})</p>
                  <p className="body-4 text-slate-900 tabular-nums mt-1">
                    {data.sustainabilitySummary.estimated.distanceSavedKm.toFixed(2)} km · {data.sustainabilitySummary.estimated.fuelSavedLitres.toFixed(3)} L · {data.sustainabilitySummary.estimated.co2AvoidedKg.toFixed(3)} kg CO2
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3 px-4 caption-3 text-slate-600">Type</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Source</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Km if alone</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Shared km</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Km saved</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Fuel saved</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">CO2 saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.sustainabilityReport.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 px-4 text-center body-6 text-slate-500">
                          No green impact records found for this period.
                        </td>
                      </tr>
                    ) : (
                      data.sustainabilityReport.map((s) => (
                        <tr key={s.id}>
                          <td className="py-3 px-4 caption-3 text-[#0D9488]">{formatStatusLabel(s.record_type)}</td>
                          <td className="py-3 px-4 caption-2 text-slate-700">{s.data_source}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{s.baseline_distance_km.toFixed(2)}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{s.shared_distance_km.toFixed(2)}</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{s.distance_saved_km.toFixed(2)} km</td>
                          <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{s.fuel_saved_litres.toFixed(3)} L</td>
                          <td className="py-3 px-4 text-right font-mono body-4 text-[#14532D] tabular-nums">{s.co2_avoided_kg.toFixed(3)} kg</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'routes' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <h2 className="title-2 text-slate-900">Trip Distance Summary</h2>
                  <p className="caption-5 text-slate-500">Distance if alone vs shared trip distance</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadCsv(
                      `ecoroute-route-performance-${selectedMonth}.csv`,
                      ['Route Code', 'Pool Code', 'Vehicle', 'Driver', 'Status', 'Km if alone', 'Shared km', 'Saved km', 'Duration min'],
                      data.routePerformanceReport.map((r) => [
                        r.route_code, r.group_code, r.vehicle_label, r.rider_name || 'No driver yet', r.status,
                        r.baseline_distance_km, r.shared_distance_km, r.distance_saved_km, r.estimated_duration_min,
                      ])
                    );
                    setNotice('Downloaded trip summary CSV.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 button-xsm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <DownloadSimple size={14} />
                  <span>Download CSV</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3 px-4 caption-3 text-slate-600">Trip</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Vehicle & Driver</th>
                      <th className="py-3 px-4 caption-3 text-slate-600">Status</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Km if alone</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Shared km</th>
                      <th className="py-3 px-4 caption-3 text-slate-600 text-right">Saved km</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.routePerformanceReport.map((r) => (
                      <tr key={r.route_code}>
                        <td className="py-3 px-4 font-mono body-4 text-slate-900">{r.route_code}</td>
                        <td className="py-3 px-4 caption-2 text-slate-600">{r.vehicle_label} · {r.rider_name || 'No driver yet'}</td>
                        <td className="py-3 px-4 caption-3 text-slate-700">{formatStatusLabel(r.status)}</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{r.baseline_distance_km.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono caption-2 tabular-nums">{r.shared_distance_km.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono body-4 text-[#14532D] tabular-nums">{r.distance_saved_km.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'mca_nep' && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="title-1 text-slate-900">MCA Semester-I Report & PPT Slides (PDF)</h2>
                  <p className="caption-2 text-slate-500 mt-1">
                    Enter your name and college details below, then download ready-to-submit PDFs with live numbers
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      exportMcaPptSummaryPdf(mcaDetails, {
                        businessReport: data.businessReport,
                        routePerformanceReport: data.routePerformanceReport,
                        sustainabilitySummary: data.sustainabilitySummary,
                        dataSources: data.dataSources,
                      });
                      setNotice('Downloaded 9-slide PPT summary PDF.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 button-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FilePdf size={15} />
                    <span>Download PPT Slides (PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportMcaActivityReportPdf(mcaDetails, {
                        businessReport: data.businessReport,
                        routePerformanceReport: data.routePerformanceReport,
                        sustainabilitySummary: data.sustainabilitySummary,
                        dataSources: data.dataSources,
                      });
                      setNotice('Downloaded MCA Report PDF.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] text-white hover:bg-[#0F4022] button-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <DownloadSimple size={15} weight="bold" />
                    <span>Download MCA Report (PDF)</span>
                  </button>
                </div>
              </div>

              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 border-b border-slate-200">
                <div>
                  <label className="block caption-1 text-slate-700 mb-1">Student full name</label>
                  <input
                    type="text"
                    value={mcaDetails.studentName}
                    onChange={(e) => setMcaDetails({ ...mcaDetails, studentName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                  />
                </div>
                <div>
                  <label className="block caption-1 text-slate-700 mb-1">Roll / seat number</label>
                  <input
                    type="text"
                    value={mcaDetails.rollNumber}
                    onChange={(e) => setMcaDetails({ ...mcaDetails, rollNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                  />
                </div>
                <div>
                  <label className="block caption-1 text-slate-700 mb-1">Faculty guide / mentor</label>
                  <input
                    type="text"
                    value={mcaDetails.mentorName}
                    onChange={(e) => setMcaDetails({ ...mcaDetails, mentorName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block caption-1 text-slate-700 mb-1">Department & college</label>
                  <input
                    type="text"
                    value={mcaDetails.instituteName}
                    onChange={(e) => setMcaDetails({ ...mcaDetails, instituteName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                  />
                </div>
                <div>
                  <label className="block caption-1 text-slate-700 mb-1">Activity dates</label>
                  <input
                    type="text"
                    value={mcaDetails.activityDates}
                    onChange={(e) => setMcaDetails({ ...mcaDetails, activityDates: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                  />
                </div>
                <div>
                  <label className="block caption-1 text-slate-700 mb-1">Total hours & academic year</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={mcaDetails.totalHours}
                      onChange={(e) => setMcaDetails({ ...mcaDetails, totalHours: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6"
                    />
                    <input
                      type="text"
                      value={mcaDetails.academicYear}
                      onChange={(e) => setMcaDetails({ ...mcaDetails, academicYear: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 body-6 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50">
                <div className="p-6">
                  <p className="caption-3 text-[#14532D]">What is inside the MCA Report PDF (A4)</p>
                  <ul className="mt-3 space-y-1.5 body-6 text-slate-700 list-disc list-inside">
                    <li>Cover page, NEP community link & signature boxes</li>
                    <li>Problem statement, project goals & 4 user roles</li>
                    <li>Live Thane West shop bill savings & fuel/CO2 tables</li>
                    <li>Challenges, key learnings & ZIP folder submission checklist</li>
                  </ul>
                </div>
                <div className="p-6">
                  <p className="caption-3 text-[#0D9488]">What is inside the PPT Slides PDF (9 Widescreen Slides)</p>
                  <ul className="mt-3 space-y-1.5 body-6 text-slate-700 list-disc list-inside">
                    <li>Slides 1–3: Title, local delivery problem & shared ride idea</li>
                    <li>Slides 4–6: Tools used, 4-step workflow & smart route planning</li>
                    <li>Slides 7–8: Live bill savings & fuel/CO2 saved charts</li>
                    <li>Slide 9: Key takeaways & presentation wrap-up</li>
                  </ul>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
