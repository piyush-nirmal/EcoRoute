import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BusinessExpenseRow,
  RoutePerformanceRow,
  SustainabilitySummaryBlock,
} from './reportExports';

export interface McaStudentDetails {
  studentName: string;
  rollNumber: string;
  instituteName: string;
  mentorName: string;
  academicYear: string;
  activityDates: string;
  totalHours: string;
}

export interface McaLiveMetrics {
  businessReport: BusinessExpenseRow[];
  routePerformanceReport: RoutePerformanceRow[];
  sustainabilitySummary: SustainabilitySummaryBlock;
  dataSources: string[];
}

function getFinalY(doc: jsPDF, fallback = 42): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number, headerTitle: string): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight <= pageHeight - 20) {
    return currentY;
  }
  doc.addPage();
  doc.setFillColor(20, 83, 45);
  doc.rect(16, 12, 178, 1.2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(headerTitle, 16, 18);
  return 26;
}

function writeSectionTitle(doc: jsPDF, y: number, num: string, title: string, runningHeader: string): number {
  y = ensureSpace(doc, y, 18, runningHeader);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20, 83, 45);
  doc.text(`${num}. ${title}`, 16, y);
  doc.setDrawColor(226, 232, 240);
  doc.line(16, y + 2, 194, y + 2);
  return y + 8;
}

function writeParagraph(doc: jsPDF, y: number, text: string, runningHeader: string, indent = 16): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  const maxWidth = 194 - indent;
  const lines = doc.splitTextToSize(text, maxWidth) as string[];
  for (const line of lines) {
    y = ensureSpace(doc, y, 6, runningHeader);
    doc.text(line, indent, y);
    y += 5.2;
  }
  return y + 2.5;
}

function writeBullet(doc: jsPDF, y: number, label: string, body: string, runningHeader: string): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const fullText = label ? `${label}: ${body}` : body;
  const lines = doc.splitTextToSize(fullText, 171) as string[];
  y = ensureSpace(doc, y, Math.min(lines.length * 5.2 + 4, 24), runningHeader);
  doc.setFillColor(13, 148, 136);
  doc.circle(18.5, y - 1.2, 1, 'F');
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) {
      y = ensureSpace(doc, y, 6, runningHeader);
    }
    if (i === 0 && label) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const prefix = `${label}: `;
      doc.text(prefix, 23, y);
      const prefixW = doc.getTextWidth(prefix);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      const restOfFirstLine = lines[0].startsWith(prefix) ? lines[0].slice(prefix.length) : lines[0];
      doc.text(restOfFirstLine, 23 + prefixW, y);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(lines[i], 23, y);
    }
    y += 5.2;
  }
  return y + 1.5;
}

export function exportMcaActivityReportPdf(
  details: McaStudentDetails,
  metrics: McaLiveMetrics
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const runningHeader = 'MCA Semester-I NEP Activity Report | EcoRoute Mumbai';

  // Page 1: Formal Cover / Title Block & Declaration
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, 210, 14, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(13, 148, 136);
  doc.text('MCA SEMESTER-I | NEP 2020 EXPERIENTIAL & COMMUNITY LEARNING REPORT', 16, 26);

  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(
    'EcoRoute Mumbai: Multi-Business Shared Delivery Optimisation & Sustainable Logistics Platform',
    178
  ) as string[];
  let y = 36;
  for (const line of titleLines) {
    doc.text(line, 16, y);
    y += 8.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Pilot Region: Thane West, Maharashtra (Naupada, Panch Pakhadi, Teen Hath Naka, Vartak Nagar)', 16, y + 2);

  autoTable(doc, {
    startY: y + 10,
    head: [['Submission Field', 'Particulars']],
    body: [
      ['Student Name', details.studentName || 'Piyush Nirmal'],
      ['Roll / Seat Number', details.rollNumber || '[Roll Number]'],
      ['Department & Institute', details.instituteName || 'Department of MCA'],
      ['Academic Year & Semester', `${details.academicYear || '2026-27'} | Semester I`],
      ['NEP Activity Category', 'Experiential Learning, Sustainability & Community Logistics'],
      ['Activity Duration & Hours', `${details.activityDates || 'Nov - Dec 2026'} (${details.totalHours || '30 Hours'})`],
      ['Faculty Mentor', details.mentorName || '[Mentor Name]'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255], fontSize: 9.5 },
    bodyStyles: { fontSize: 9.5, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 62 } },
    margin: { left: 16, right: 16 },
  });

  y = getFinalY(doc, 120) + 12;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, y, 178, 56, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Student Declaration & Mentor Verification', 22, y + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const declLines = doc.splitTextToSize(
    `I hereby declare that this MCA Semester-I NEP Activity Report on EcoRoute Mumbai is an authentic record of independent software design, algorithmic modelling, and community logistics analysis completed under the guidance of ${details.mentorName || 'my faculty mentor'}.`,
    166
  ) as string[];
  doc.text(declLines, 22, y + 17);

  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Student Signature: ________________________', 22, y + 40);
  doc.text('Mentor Signature: ________________________', 112, y + 40);
  doc.text(`Date: ${new Date().toLocaleDateString()}`, 22, y + 49);

  // Page 2+: Report Body
  doc.addPage();
  y = 24;

  y = writeSectionTitle(doc, y, '1', 'Introduction & Alignment with NEP 2020', runningHeader);
  y = writeParagraph(
    doc,
    y,
    'The National Education Policy (NEP) 2020 promotes multidisciplinary, experiential, and community-oriented education where technical coursework directly addresses local societal challenges. EcoRoute Mumbai translates full-stack web engineering, spatial routing algorithms, and sustainable transport accounting into a working platform for small independent merchants in Thane West, Maharashtra.',
    runningHeader
  );

  y = writeSectionTitle(doc, y, '2', 'Problem Identification in Local Retail Delivery', runningHeader);
  y = writeParagraph(
    doc,
    y,
    'Independent neighbourhood stores such as groceries, bakeries, and general merchants frequently serve identical apartment societies across Naupada, Panch Pakhadi, Teen Hath Naka, and Vartak Nagar within overlapping morning and afternoon slots. Because each store dispatches riders independently, three structural inefficiencies emerge:',
    runningHeader
  );
  y = writeBullet(doc, y, 'Duplicated Travel', 'Multiple half-empty two-wheelers traverse the exact same residential lanes.', runningHeader);
  y = writeBullet(doc, y, 'High Dispatch Cost', 'Single shops absorb full rider base costs (INR 88 to INR 105 per solo run in pilot benchmarks).', runningHeader);
  y = writeBullet(doc, y, 'Privacy Barrier', 'Competing stores refuse to share logistics if customer names, phone numbers, or prices are exposed.', runningHeader);

  y = writeSectionTitle(doc, y, '3', 'Activity Objectives & Methodology', runningHeader);
  y = writeBullet(doc, y, 'Privacy Isolation', 'Enforce strict role-based API isolation so partner stores see only drop locality, weight, and delivery window.', runningHeader);
  y = writeBullet(doc, y, 'Compatibility Matching', 'Group orders across verified businesses based on proximity, overlapping time windows, and vehicle limits.', runningHeader);
  y = writeBullet(doc, y, 'Constrained Routing', 'Sequence stops using Nearest-Neighbour + Two-Opt local search with pickup-before-delivery precedence.', runningHeader);
  y = writeBullet(doc, y, 'Fair Cost Allocation', 'Apply a INR 45.00 minimum dispatch floor plus marginal distance sharing reconciled to exact route totals.', runningHeader);
  y = writeBullet(doc, y, 'Honest Impact Accounting', 'Separate actual completed shared runs from estimated pending proposals using documented emission factors.', runningHeader);

  y = writeSectionTitle(doc, y, '4', 'System Architecture & Implemented Workflows', runningHeader);
  y = writeParagraph(
    doc,
    y,
    'The application is built with React, TypeScript, Tailwind CSS, Leaflet (OpenStreetMap), Recharts, and a Node.js + Express REST API backed by SQLite (with a Supabase PostgreSQL schema ready for hosted deployment). Four operational personas are supported: Business Owner, Delivery Manager, Delivery Rider, and Administrator. Key workflows include order geocoding, shared pool proposal generation, multi-business cost approval, animated Leaflet vehicle movement simulation (1x, 2x, 5x playback), step-by-step rider confirmation, and CSV/PDF reporting.',
    runningHeader
  );

  y = writeSectionTitle(doc, y, '5', 'Live Pilot Data Summary (Thane West Demonstration)', runningHeader);
  y = ensureSpace(doc, y, 52, runningHeader);

  const totalShared = metrics.businessReport.reduce((s, b) => s + b.total_shared_cost_inr, 0);
  const totalBaseline = metrics.businessReport.reduce((s, b) => s + b.total_baseline_cost_inr, 0);
  const totalSavings = metrics.businessReport.reduce((s, b) => s + b.total_savings_inr, 0);

  autoTable(doc, {
    startY: y,
    head: [['Participating Business', 'Locality', 'Orders', 'Shared Pools', 'Shared INR', 'Solo Baseline INR', 'Net Savings INR']],
    body: [
      ...metrics.businessReport.map((b) => [
        b.name,
        b.locality,
        b.total_orders,
        b.pool_count,
        b.total_shared_cost_inr.toFixed(2),
        b.total_baseline_cost_inr.toFixed(2),
        b.total_savings_inr.toFixed(2),
      ]),
      [
        'Combined Pilot Total',
        'Thane West',
        metrics.businessReport.reduce((s, b) => s + b.total_orders, 0),
        '-',
        totalShared.toFixed(2),
        totalBaseline.toFixed(2),
        totalSavings.toFixed(2),
      ],
    ],
    headStyles: { fillColor: [20, 83, 45], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 16, right: 16 },
  });

  y = getFinalY(doc, y + 30) + 8;

  y = writeSectionTitle(doc, y, '6', 'Sustainability & Emission Assumptions', runningHeader);
  y = ensureSpace(doc, y, 36, runningHeader);
  autoTable(doc, {
    startY: y,
    head: [['Impact Classification', 'Count', 'Solo Baseline km', 'Shared km', 'Saved km', 'Fuel Saved (L)', 'CO2 Avoided (kg)']],
    body: [
      [
        'Actual Completed Trips',
        metrics.sustainabilitySummary.actual.count,
        metrics.sustainabilitySummary.actual.baselineDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.actual.sharedDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.actual.distanceSavedKm.toFixed(2),
        metrics.sustainabilitySummary.actual.fuelSavedLitres.toFixed(3),
        metrics.sustainabilitySummary.actual.co2AvoidedKg.toFixed(3),
      ],
      [
        'Proposed Pools (Estimated)',
        metrics.sustainabilitySummary.estimated.count,
        metrics.sustainabilitySummary.estimated.baselineDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.sharedDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.distanceSavedKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.fuelSavedLitres.toFixed(3),
        metrics.sustainabilitySummary.estimated.co2AvoidedKg.toFixed(3),
      ],
    ],
    headStyles: { fillColor: [13, 148, 136], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 16, right: 16 },
  });

  y = getFinalY(doc, y + 28) + 8;
  y = writeParagraph(
    doc,
    y,
    'Model Parameters: Solo petrol two-wheeler benchmark (0.028 L/km, 2.31 kg CO2/L) compared against shared electric cargo three-wheeler (0.065 kWh/km, 0.71 kg CO2/kWh India CEA grid factor) and CNG cargo van (0.045 kg/km, 2.75 kg CO2/kg) using a 1.28x Thane West road factor and 22 km/h urban speed. Negative savings are reported honestly if detours exceed solo distance.',
    runningHeader
  );

  y = writeSectionTitle(doc, y, '7', 'Challenges, Key Learnings & Conclusion', runningHeader);
  y = writeBullet(doc, y, 'Technical Learning', 'Designed RBAC data redaction, spatial route heuristics, interactive Leaflet vehicle animation, and SQL subquery reconciliation.', runningHeader);
  y = writeBullet(doc, y, 'Community Insight', 'Local business adoption depends on cost transparency (minimum floor + marginal split) and customer privacy guarantees.', runningHeader);
  y = writeParagraph(
    doc,
    y,
    'Conclusion: EcoRoute Mumbai demonstrates how neighbourhood-scale shared logistics software can cut duplicated delivery travel, lower operating costs for small merchants, and reduce urban transport emissions in alignment with NEP 2020 experiential learning goals.',
    runningHeader
  );

  y = writeSectionTitle(doc, y, '8', 'Appendix: Supporting Evidence Checklist for ZIP Submission', runningHeader);
  y = ensureSpace(doc, y, 48, runningHeader);
  autoTable(doc, {
    startY: y,
    head: [['Evidence ID', 'Suggested File Name', 'Screen / Artifact Captured']],
    body: [
      ['Figure 1', 'evidence/01_landing_overview.png', 'EcoRoute Mumbai Landing Page & Operations Overview'],
      ['Figure 2', 'evidence/02_privacy_pool.png', 'Shared Delivery Pool showing partner order privacy isolation'],
      ['Figure 3', 'evidence/03_approvals_cost_split.png', 'Multi-business Approval & Marginal Cost Split table'],
      ['Figure 4', 'evidence/04_route_simulation.png', 'Leaflet Route Map with animated live vehicle movement'],
      ['Figure 5', 'evidence/05_sustainability_reports.png', 'Sustainability Analytics & Exported PDF/CSV statements'],
      ['Video 1', 'evidence/06_demo_walkthrough.mp4', 'Short screen recording switching roles and simulating route'],
    ],
    headStyles: { fillColor: [20, 83, 45], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 16, right: 16 },
  });

  // Add page numbers to every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `EcoRoute Mumbai | ${details.studentName || 'Piyush Nirmal'} | Page ${p} of ${totalPages}`,
      16,
      288
    );
  }

  doc.save('mca-sem1-nep-activity-report-ecoroute.pdf');
}

export function exportMcaPptSummaryPdf(
  details: McaStudentDetails,
  metrics: McaLiveMetrics
) {
  // Widescreen 16:9 Landscape Slide Deck (297mm x 167mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [297, 167] });
  const totalSlides = 9;

  const drawSlideChrome = (slideNum: number, kicker: string, title: string) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, 297, 167, 'F');

    doc.setFillColor(20, 83, 45);
    doc.rect(0, 0, 297, 5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(13, 148, 136);
    doc.text(kicker.toUpperCase(), 18, 18);

    doc.setFontSize(20);
    doc.setTextColor(15, 23, 42);
    doc.text(title, 18, 28);

    doc.setDrawColor(226, 232, 240);
    doc.line(18, 33, 279, 33);

    // Footer bar
    doc.setDrawColor(226, 232, 240);
    doc.line(18, 154, 279, 154);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `EcoRoute Mumbai | MCA Sem-I NEP Presentation | ${details.studentName || 'Piyush Nirmal'}`,
      18,
      161
    );
    doc.text(`Slide ${String(slideNum).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`, 259, 161);
  };

  const drawSlideCards = (
    items: Array<{ heading: string; text: string }>,
    startY = 44,
    cols = 3
  ) => {
    const gap = 8;
    const totalW = 261;
    const cardW = (totalW - gap * (cols - 1)) / cols;
    const cardH = 92;

    items.forEach((item, idx) => {
      const col = idx % cols;
      const x = 18 + col * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, startY, cardW, cardH, 3, 3, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(20, 83, 45);
      const hLines = doc.splitTextToSize(item.heading, cardW - 14) as string[];
      doc.text(hLines, x + 7, startY + 13);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(51, 65, 85);
      const bLines = doc.splitTextToSize(item.text, cardW - 14) as string[];
      doc.text(bLines, x + 7, startY + 26);
    });
  };

  // SLIDE 1: Cover Slide
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, 297, 167, 'F');
  doc.setFillColor(13, 148, 136);
  doc.rect(18, 28, 28, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(167, 243, 208);
  doc.text('MCA SEMESTER-I | NEP ACTIVITY PRESENTATION', 18, 40);

  doc.setFontSize(29);
  doc.setTextColor(255, 255, 255);
  doc.text('EcoRoute Mumbai', 18, 57);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(15);
  doc.setTextColor(226, 232, 240);
  doc.text('Multi-Business Shared Delivery Optimisation & Sustainable Logistics Platform', 18, 69);
  doc.setFontSize(11.5);
  doc.setTextColor(167, 243, 208);
  doc.text('Pilot Region: Thane West, Maharashtra (Naupada, Panch Pakhadi, Teen Hath Naka, Vartak Nagar)', 18, 81);

  doc.setDrawColor(45, 138, 86);
  doc.line(18, 108, 279, 108);

  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(`Presented By: ${details.studentName || 'Piyush Nirmal'} (${details.rollNumber || 'MCA Sem-I'})`, 18, 121);
  doc.text(`Institute: ${details.instituteName || 'Department of MCA'}`, 18, 130);
  doc.text(`Faculty Mentor: ${details.mentorName || '[Mentor Name]'} | Duration: ${details.totalHours || '30 Hours'}`, 18, 139);
  doc.text('Slide 01 / 09', 258, 152);

  // SLIDE 2: Problem Statement
  doc.addPage();
  drawSlideChrome(2, '01. Problem Statement', 'Why Local Neighbourhood Deliveries Waste Fuel & Money');
  drawSlideCards([
    {
      heading: 'Fragmented Solo Trips',
      text: 'Independent grocers, bakeries, and general stores deliver to the exact same Thane West apartment blocks during overlapping 2-hour slots using separate half-empty riders.',
    },
    {
      heading: 'High Per-Shop Expense',
      text: 'Each store pays its own base dispatch fee and rider travel cost (INR 88 to INR 105 per solo run in our pilot model), squeezing margins on small neighbourhood orders.',
    },
    {
      heading: 'Trust & Privacy Gap',
      text: 'Local businesses avoid informal sharing because they will not expose private customer names, phone numbers, or order values to competing shops.',
    },
  ]);

  // SLIDE 3: Core Concept & Objectives
  doc.addPage();
  drawSlideChrome(3, '02. Core Concept', 'One Neighbourhood + Multiple Shops + One Shared Route');
  drawSlideCards([
    {
      heading: 'Privacy-First Pooling',
      text: 'Shops submit orders into a shared pool. Partner merchants see only locality zone, weight, volume, and time window - customer PII remains strictly isolated.',
    },
    {
      heading: 'Fair Cost Splitting',
      text: 'Participating shops pay a INR 45.00 dispatch floor plus a marginal share based on the extra road km their stops add, reconciled to exact trip totals.',
    },
    {
      heading: 'Measurable Sustainability',
      text: 'Consolidating runs onto EV cargo three-wheelers or CNG vans cuts road kilometres and avoids unnecessary petrol two-wheeler emissions.',
    },
  ]);

  // SLIDE 4: System Architecture & Tech Stack
  doc.addPage();
  drawSlideChrome(4, '03. Technology Stack', 'Zero-Cost Open Architecture Built for Live Demonstration');
  autoTable(doc, {
    startY: 44,
    head: [['Layer', 'Technologies Used', 'Purpose in EcoRoute Mumbai']],
    body: [
      ['Frontend UI', 'React 19, TypeScript, Tailwind CSS v4, Recharts', '4-role operations workspace, analytics charts, responsive forms'],
      ['Interactive Maps', 'Leaflet, OpenStreetMap, Nominatim + Thane fallback', 'Stop pin visualisation, coordinate geocoding, live vehicle simulation'],
      ['Route Optimiser', 'TypeScript Nearest-Neighbour + Two-Opt Heuristic', 'Pickup-before-delivery sequencing, capacity & time-window checks'],
      ['Backend & RBAC', 'Node.js, Express.js, Zod Validation', 'Role-isolated REST APIs, compatibility matching, cost allocation'],
      ['Persistence & Export', 'SQLite (Supabase PostgreSQL schema ready), jsPDF', 'Persistent pilot database plus formatted CSV and PDF downloads'],
    ],
    headStyles: { fillColor: [20, 83, 45], fontSize: 10 },
    bodyStyles: { fontSize: 9.5, cellPadding: 4 },
    margin: { left: 18, right: 18 },
  });

  // SLIDE 5: End-to-End Workflow
  doc.addPage();
  drawSlideChrome(5, '04. Operational Workflow', 'Four Coordinated Roles From Order Entry to Delivery Proof');
  drawSlideCards(
    [
      {
        heading: '1. Business Owner',
        text: 'Logs customer orders, reviews compatible pool proposals, compares allocated fee vs solo baseline, and approves or rejects before dispatch.',
      },
      {
        heading: '2. Delivery Manager',
        text: 'Groups compatible multi-shop orders, runs the constrained route optimiser, simulates vehicle travel on the map, and assigns a rider.',
      },
      {
        heading: '3. Delivery Rider',
        text: 'Follows the ordered pickup-before-delivery checklist, marks pickups and drop-offs complete, and triggers real sustainability logs.',
      },
      {
        heading: '4. Administrator',
        text: 'Verifies onboarding storefronts and riders, manages accounts, configures emission factors, and audits platform activity.',
      },
    ],
    44,
    4
  );

  // SLIDE 6: Route Optimisation & Live Simulation
  doc.addPage();
  drawSlideChrome(6, '05. Route Heuristic & Simulation', 'Constrained Routing with Real-Time Map Playback');
  drawSlideCards(
    [
      {
        heading: 'Heuristic Solver Logic',
        text: 'Constructs a feasible pickup-before-delivery tour with Nearest-Neighbour and refines distance using Two-Opt edge swaps while preserving precedence, payload kg/L limits, and time windows (1.28x street factor, 22 km/h speed).',
      },
      {
        heading: 'Animated Live Vehicle Simulation',
        text: 'Interactive Leaflet map animates the assigned EV/CNG vehicle along route legs with directional bearing, live traversed trail, 1x/2x/5x playback speed, progress scrubber, cargo load counter, and active stop row highlighting.',
      },
    ],
    44,
    2
  );

  // SLIDE 7: Live Pilot Metrics & Cost Savings
  doc.addPage();
  drawSlideChrome(7, '06. Live Pilot Economics', 'Thane West Cost Split: Shared Pool vs Solo Baseline');
  autoTable(doc, {
    startY: 44,
    head: [['Demo Storefront', 'Locality', 'Orders', 'Shared Pools', 'Shared Fee (INR)', 'Solo Baseline (INR)', 'Net Savings (INR)']],
    body: metrics.businessReport.map((b) => [
      b.name,
      b.locality,
      b.total_orders,
      b.pool_count,
      `INR ${b.total_shared_cost_inr.toFixed(2)}`,
      `INR ${b.total_baseline_cost_inr.toFixed(2)}`,
      `INR ${b.total_savings_inr.toFixed(2)}`,
    ]),
    headStyles: { fillColor: [20, 83, 45], fontSize: 10 },
    bodyStyles: { fontSize: 10, cellPadding: 4.5 },
    margin: { left: 18, right: 18 },
  });

  // SLIDE 8: Sustainability & Transparent Assumptions
  doc.addPage();
  drawSlideChrome(8, '07. Sustainability Impact', 'Actual Completed Runs vs Estimated Proposed Pools');
  autoTable(doc, {
    startY: 44,
    head: [['Category', 'Trips / Pools', 'Solo km', 'Shared km', 'Saved km', 'Fuel Saved (L)', 'CO2 Avoided (kg)']],
    body: [
      [
        'Actual Completed Trips',
        metrics.sustainabilitySummary.actual.count,
        metrics.sustainabilitySummary.actual.baselineDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.actual.sharedDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.actual.distanceSavedKm.toFixed(2),
        metrics.sustainabilitySummary.actual.fuelSavedLitres.toFixed(3),
        metrics.sustainabilitySummary.actual.co2AvoidedKg.toFixed(3),
      ],
      [
        'Proposed Pools (Estimated)',
        metrics.sustainabilitySummary.estimated.count,
        metrics.sustainabilitySummary.estimated.baselineDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.sharedDistanceKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.distanceSavedKm.toFixed(2),
        metrics.sustainabilitySummary.estimated.fuelSavedLitres.toFixed(3),
        metrics.sustainabilitySummary.estimated.co2AvoidedKg.toFixed(3),
      ],
    ],
    headStyles: { fillColor: [13, 148, 136], fontSize: 10 },
    bodyStyles: { fontSize: 10, cellPadding: 4.5 },
    margin: { left: 18, right: 18 },
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const noteLines = doc.splitTextToSize(
    'Transparent Assumptions: Solo baseline uses 0.028 L/km petrol (2.31 kg CO2/L). Shared EV uses 0.065 kWh/km with 0.71 kg CO2/kWh India CEA grid factor. Detours longer than solo trips are flagged honestly.',
    261
  ) as string[];
  doc.text(noteLines, 18, getFinalY(doc, 92) + 12);

  // SLIDE 9: Learnings & Conclusion
  doc.addPage();
  drawSlideChrome(9, '08. Conclusion & Learnings', 'Key Takeaways & Future Readiness for Thane West Merchants');
  drawSlideCards([
    {
      heading: 'Key Learnings',
      text: 'Built real RBAC privacy isolation, constraint-aware vehicle routing heuristics, geospatial map playback, and accurate SQL financial reconciliation.',
    },
    {
      heading: 'Real-World Readiness',
      text: 'Database migration scripts for Supabase PostgreSQL and automated CSV/PDF statements allow seamless transition from classroom prototype to merchant pilot.',
    },
    {
      heading: 'NEP 2020 Impact',
      text: 'Demonstrates how practical MCA software engineering reduces local delivery expenses and cuts avoidable neighbourhood transport emissions.',
    },
  ]);

  doc.save('ecoroute-mumbai-mca-ppt-summary.pdf');
}
