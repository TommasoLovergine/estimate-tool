import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import ExcelJS from "exceljs";

// ── Theme definitions ──────────────────────────────────────────────────────────
const THEMES = {
  midnight: {
    name:        "Midnight",
    headerBg:    "FF1E293B",
    headerFg:    "FFFFFFFF",
    accentBg:    "FFF59E0B",
    accentFg:    "FF1E293B",
    subheadBg:   "FF334155",
    subheadFg:   "FFFFFFFF",
    altRowBg:    "FFFFF9E6",
  },
  meadow: {
    name:        "Meadow",
    headerBg:    "FF1E293B",
    headerFg:    "FFFFFFFF",
    accentBg:    "FF10B981",
    accentFg:    "FFFFFFFF",
    subheadBg:   "FF065F46",
    subheadFg:   "FFFFFFFF",
    altRowBg:    "FFF0FDF4",
  },
} as const;
type ThemeKey = keyof typeof THEMES;

function brand(key: string): typeof THEMES[ThemeKey] {
  return THEMES[(key as ThemeKey) in THEMES ? (key as ThemeKey) : "midnight"];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function addWorkingDays(date: Date, days: number): Date {
  if (days <= 0) return new Date(date);
  const d = new Date(date);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) added++;
  }
  return d;
}
function fmtDate(d: Date): string {
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// ── Style helpers ─────────────────────────────────────────────────────────────
function styleHeader(row: ExcelJS.Row, b: typeof THEMES[ThemeKey]) {
  row.eachCell((cell) => {
    cell.fill   = { type: "pattern", pattern: "solid", fgColor: { argb: b.headerBg } };
    cell.font   = { bold: true, color: { argb: b.headerFg }, size: 10 };
    cell.border = { bottom: { style: "thin", color: { argb: b.accentBg } } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });
  row.height = 22;
}

function styleTitleRow(row: ExcelJS.Row, b: typeof THEMES[ThemeKey]) {
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.accentBg } };
    cell.font = { bold: true, color: { argb: b.accentFg }, size: 12 };
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  });
  row.height = 28;
}

function styleMilestoneRow(row: ExcelJS.Row, b: typeof THEMES[ThemeKey]) {
  row.eachCell((cell) => {
    cell.fill   = { type: "pattern", pattern: "solid", fgColor: { argb: b.subheadBg } };
    cell.font   = { bold: true, color: { argb: b.subheadFg }, size: 10 };
    cell.alignment = { vertical: "middle" };
  });
  row.height = 18;
}

function styleDataRow(row: ExcelJS.Row, isAlt: boolean, b: typeof THEMES[ThemeKey]) {
  if (isAlt) {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.altRowBg } };
    });
  }
  row.height = 16;
}

function styleTotalRow(row: ExcelJS.Row, b: typeof THEMES[ThemeKey]) {
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.accentBg } };
    cell.font = { bold: true, color: { argb: b.accentFg }, size: 10 };
    cell.alignment = { vertical: "middle" };
  });
  row.height = 20;
}

// ── Route ─────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireEstimateAccess(id, "view");
  if (auth instanceof NextResponse) return auth;
  const url = new URL(req.url);
  const includeRequired = url.searchParams.get("required") !== "false";
  const includeOptional = url.searchParams.get("optional") !== "false";
  const b = brand(url.searchParams.get("brand") ?? "midnight");

  const estimate = await prisma.estimate.findUnique({
    where: { id },
    include: {
      milestones: {
        include: {
          activities: {
            include: { allocations: { include: { roleType: true } } },
            orderBy: { order: "asc" },
          },
        },
        orderBy: { order: "asc" },
      },
      licenses: true,
    },
  });

  if (!estimate) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const wb = new ExcelJS.Workbook();
  wb.creator = b.name;
  wb.created = new Date();

  // ── Column letter helper (1-based) ────────────────────────────────────────────
  function colLetter(n: number): string {
    let s = "";
    let m = n;
    while (m > 0) { m--; s = String.fromCharCode(65 + (m % 26)) + s; m = Math.floor(m / 26); }
    return s;
  }

  // ── Effort sheet ─────────────────────────────────────────────────────────────
  // Layout: Activity | Description | [Type] | RoleType… | Total Days | Total Cost
  function buildEffortSheet(label: string, filterOptional: boolean | null): {
    totalRowNum: number;
    totalCostColLetter: string;
    typeColLetter: string | null;
  } {
    // Collect role types used in this sheet (respecting filters)
    const rtMap = new Map<string, { name: string; dailyRate: number }>();
    for (const ms of estimate!.milestones) {
      for (const act of ms.activities) {
        if (filterOptional !== null && act.isOptional !== filterOptional) continue;
        if (!includeRequired && !act.isOptional) continue;
        if (!includeOptional && act.isOptional) continue;
        for (const al of act.allocations) {
          if (!rtMap.has(al.roleType.id))
            rtMap.set(al.roleType.id, { name: al.roleType.name, dailyRate: al.roleType.dailyRate });
        }
      }
    }
    const roleTypes = [...rtMap.entries()]
      .map(([id, rt]) => ({ id, ...rt }))
      .sort((a, x) => a.name.localeCompare(x.name));

    // filterOptional === null means both types on same sheet → include Type column
    const hasTypeCol = filterOptional === null;

    // Column index positions (1-based)
    const COL_ACTIVITY = 1;
    const COL_TYPE     = hasTypeCol ? 3 : null;
    const roleStartCol    = hasTypeCol ? 4 : 3;
    const totalDaysCol    = roleStartCol + roleTypes.length;
    const totalCostCol    = totalDaysCol + 1;
    const totalCols       = totalCostCol;

    const lastColLetter = colLetter(totalCols);

    const ws = wb.addWorksheet(label, { views: [{ showGridLines: false }] });
    ws.columns = [
      { key: "activity",    width: 34 },
      { key: "description", width: 38 },
      ...(hasTypeCol ? [{ key: "type", width: 11 }] : []),
      ...roleTypes.map((rt) => ({ key: rt.id, width: Math.max(rt.name.length + 2, 10) })),
      { key: "totalDays",  width: 13 },
      { key: "totalCost",  width: 17 },
    ];

    // Title
    const titleRow = ws.addRow([`${b.name}  ·  ${estimate!.name}`]);
    ws.mergeCells(`${colLetter(COL_ACTIVITY)}${titleRow.number}:${lastColLetter}${titleRow.number}`);
    styleTitleRow(titleRow, b);

    // Meta
    const metaRow = ws.addRow([`Client: ${estimate!.client}   ·   ${label}`]);
    ws.mergeCells(`${colLetter(COL_ACTIVITY)}${metaRow.number}:${lastColLetter}${metaRow.number}`);
    metaRow.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.headerBg } };
      cell.font = { color: { argb: "FFCCCCCC" }, size: 9 };
      cell.alignment = { indent: 1 };
    });
    metaRow.height = 16;

    ws.addRow([]);

    // Header
    const hdrValues: string[] = [
      "Activity", "Description",
      ...(hasTypeCol ? ["Type"] : []),
      ...roleTypes.map((rt) => rt.name),
      "Total Days", "Total Cost (€)",
    ];
    const hdr = ws.addRow(hdrValues);
    styleHeader(hdr, b);

    // Sub-header: rates
    const rateValues: string[] = [
      "", "",
      ...(hasTypeCol ? [""] : []),
      ...roleTypes.map((rt) => `€${rt.dailyRate}/d`),
      "", "",
    ];
    const rateRow = ws.addRow(rateValues);
    rateRow.eachCell((cell, colIdx) => {
      if (colIdx >= roleStartCol && colIdx < totalDaysCol) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.headerBg } };
        cell.font = { italic: true, size: 8, color: { argb: "FFAAAAAA" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
      } else {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.headerBg } };
      }
    });
    rateRow.height = 14;

    const milestoneSubtotalRows: number[] = [];  // row numbers of milestone header rows (for grand total)
    let rowIdx = 0;

    for (const milestone of estimate!.milestones) {
      const relevantActs = milestone.activities.filter((act) => {
        if (filterOptional !== null && act.isOptional !== filterOptional) return false;
        if (!includeRequired && !act.isOptional) return false;
        if (!includeOptional && act.isOptional) return false;
        return true;
      });
      if (relevantActs.length === 0) continue;

      // Milestone header row — pre-fill with nulls so all cells are addressable
      const mRowData: (string | null)[] = [milestone.name, ...Array(totalCols - 1).fill(null)];
      const mRow = ws.addRow(mRowData);
      const mRowNum = mRow.number;

      // Merge only the label columns (Activity + Description [+ Type])
      const labelEndCol = hasTypeCol ? 3 : 2;
      ws.mergeCells(`${colLetter(COL_ACTIVITY)}${mRowNum}:${colLetter(labelEndCol)}${mRowNum}`);

      // Style milestone row background across all columns
      mRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.subheadBg } };
        cell.font = { bold: true, color: { argb: b.subheadFg }, size: 10 };
        cell.alignment = { vertical: "middle" };
      });
      mRow.height = 18;

      let firstMsActRow: number | null = null;
      let lastMsActRow:  number | null = null;

      for (const act of relevantActs) {
        const rowValues: (string | number | null)[] = [
          act.name,
          act.description ?? "",
          ...(hasTypeCol ? [act.isOptional ? "Optional" : "Required"] : []),
          ...roleTypes.map((rt) => {
            const al = act.allocations.find((a) => a.roleTypeId === rt.id);
            return al ? al.days : null;
          }),
          null, // total days — formula below
          null, // total cost — formula below
        ];
        const r = ws.addRow(rowValues);

        // Total Days = SUM of all role type columns
        if (roleTypes.length > 0) {
          const firstRoleLetter = colLetter(roleStartCol);
          const lastRoleLetter  = colLetter(totalDaysCol - 1);
          r.getCell(totalDaysCol).value = { formula: `SUM(${firstRoleLetter}${r.number}:${lastRoleLetter}${r.number})` };
          r.getCell(totalDaysCol).numFmt = "General";

          // Total Cost = Σ (days_col × rate) for each role type
          const costParts = roleTypes.map((rt, i) => `${colLetter(roleStartCol + i)}${r.number}*${rt.dailyRate}`);
          r.getCell(totalCostCol).value = { formula: costParts.join("+") };
          r.getCell(totalCostCol).numFmt = '#,##0.00 "€"';
        }

        // Center-align numeric role columns
        for (let ci = roleStartCol; ci <= totalDaysCol; ci++) {
          r.getCell(ci).alignment = { horizontal: "center", vertical: "middle" };
        }

        styleDataRow(r, rowIdx % 2 === 1, b);
        if (firstMsActRow === null) firstMsActRow = r.number;
        lastMsActRow = r.number;
        rowIdx++;
      }

      // Fill milestone header with phase subtotals (SUM of its own activity rows)
      if (firstMsActRow !== null && lastMsActRow !== null && roleTypes.length > 0) {
        for (let i = 0; i < roleTypes.length; i++) {
          const colIdx = roleStartCol + i;
          const colLtr = colLetter(colIdx);
          const cell = mRow.getCell(colIdx);
          cell.value = { formula: `SUM(${colLtr}${firstMsActRow}:${colLtr}${lastMsActRow})` };
          cell.numFmt = "General";
          cell.alignment = { horizontal: "center", vertical: "middle" };
        }
        const tdCell = mRow.getCell(totalDaysCol);
        tdCell.value = { formula: `SUM(${colLetter(totalDaysCol)}${firstMsActRow}:${colLetter(totalDaysCol)}${lastMsActRow})` };
        tdCell.numFmt = "General";
        tdCell.alignment = { horizontal: "center", vertical: "middle" };

        const tcCell = mRow.getCell(totalCostCol);
        tcCell.value = { formula: `SUM(${colLetter(totalCostCol)}${firstMsActRow}:${colLetter(totalCostCol)}${lastMsActRow})` };
        tcCell.numFmt = '#,##0.00 "€"';
        tcCell.alignment = { horizontal: "right", vertical: "middle" };

        milestoneSubtotalRows.push(mRowNum);
      }
    }

    ws.addRow([]);
    const blankCells: (string | null)[] = [
      "", "",
      ...(hasTypeCol ? [""] : []),
      ...roleTypes.map(() => null),
      "TOTAL", null,
    ];
    const totalRow = ws.addRow(blankCells);
    if (milestoneSubtotalRows.length > 0) {
      // Sum milestone subtotals — avoids double-counting activity rows that fall inside the range
      const costRefs = milestoneSubtotalRows.map((rn) => `${colLetter(totalCostCol)}${rn}`).join(",");
      totalRow.getCell(totalCostCol).value = { formula: `SUM(${costRefs})` };
    }
    totalRow.getCell(totalCostCol).numFmt = '#,##0.00 "€"';
    styleTotalRow(totalRow, b);

    return {
      totalRowNum:         totalRow.number,
      totalCostColLetter:  colLetter(totalCostCol),
      typeColLetter:       COL_TYPE !== null ? colLetter(COL_TYPE) : null,
    };
  }

  let effortLabel: string | null = null;
  let effortTotalRowNum = 0;
  let effortTotalCostColLetter = "B"; // fallback
  let effortTypeColLetter: string | null = null;
  let effortBothTypes = false;

  if (includeRequired && includeOptional) {
    const { totalRowNum, totalCostColLetter, typeColLetter } = buildEffortSheet("Effort", null);
    effortLabel             = "Effort";
    effortTotalRowNum       = totalRowNum;
    effortTotalCostColLetter = totalCostColLetter;
    effortTypeColLetter     = typeColLetter;
    effortBothTypes         = true;
  } else if (includeRequired) {
    const { totalRowNum, totalCostColLetter } = buildEffortSheet("Effort – Required", false);
    effortLabel             = "Effort – Required";
    effortTotalRowNum       = totalRowNum;
    effortTotalCostColLetter = totalCostColLetter;
  } else if (includeOptional) {
    const { totalRowNum, totalCostColLetter } = buildEffortSheet("Effort – Optional", true);
    effortLabel             = "Effort – Optional";
    effortTotalRowNum       = totalRowNum;
    effortTotalCostColLetter = totalCostColLetter;
  }

  // ── Licensing sheet ───────────────────────────────────────────────────────────
  // Columns: A=partner, B=product, C=qty, D=unit, E=margin, F=sell, G=total
  const wsLic = wb.addWorksheet("Licensing", { views: [{ showGridLines: false }] });
  wsLic.columns = [
    { key: "partner",  width: 22 },
    { key: "product",  width: 30 },
    { key: "qty",      width: 8  },
    { key: "unit",     width: 18 },
    { key: "margin",   width: 13 },
    { key: "sell",     width: 18 },
    { key: "total",    width: 16 },
  ];

  const licTitle = wsLic.addRow([`${b.name}  ·  ${estimate.name}  ·  Licensing`]);
  wsLic.mergeCells(`A${licTitle.number}:G${licTitle.number}`);
  styleTitleRow(licTitle, b);
  wsLic.addRow([]);

  const licHdr = wsLic.addRow(["Partner", "Product", "Qty", "Unit Price", "Margin %", "Sell Price", "Total"]);
  styleHeader(licHdr, b);

  let firstLicRow: number | null = null;
  let lastLicRow: number | null = null;
  let licIdx = 0;

  for (const lic of estimate.licenses) {
    if (!includeRequired && !lic.isOptional) continue;
    if (!includeOptional && lic.isOptional) continue;

    const r = wsLic.addRow([
      lic.partner, lic.product, lic.quantity, lic.unitPrice, lic.margin, null, null,
    ]);
    // Formulas: sell = unit * (1 + margin/100), total = qty * sell
    r.getCell(6).value = { formula: `D${r.number}*(1+E${r.number}/100)` };
    r.getCell(7).value = { formula: `C${r.number}*F${r.number}` };
    r.getCell(4).numFmt = '#,##0.00 "€"';
    r.getCell(6).numFmt = '#,##0.00 "€"';
    r.getCell(7).numFmt = '#,##0.00 "€"';
    r.getCell(5).numFmt = '0.00"%"';

    styleDataRow(r, licIdx % 2 === 1, b);
    if (firstLicRow === null) firstLicRow = r.number;
    lastLicRow = r.number;
    licIdx++;
  }

  wsLic.addRow([]);
  const licTotalRow = wsLic.addRow(["", "", "", "", "", "TOTAL", null]);
  if (firstLicRow !== null && lastLicRow !== null) {
    licTotalRow.getCell(7).value = { formula: `SUM(G${firstLicRow}:G${lastLicRow})` };
  }
  licTotalRow.getCell(7).numFmt = '#,##0.00 "€"';
  styleTotalRow(licTotalRow, b);

  // ── Summary sheet ─────────────────────────────────────────────────────────────
  const wsSumm = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  wsSumm.columns = [{ key: "label", width: 28 }, { key: "value", width: 22 }];

  const summTitle = wsSumm.addRow([`${b.name}  ·  Estimate Summary`]);
  wsSumm.mergeCells(`A${summTitle.number}:B${summTitle.number}`);
  styleTitleRow(summTitle, b);
  wsSumm.addRow([]);

  const infoRows: [string, string][] = [
    ["Client",   estimate.client],
    ["Estimate", estimate.name],
    ["Status",   estimate.status.toUpperCase()],
  ];
  if (estimate.startDate) infoRows.push(["Project Start", fmtDate(new Date(estimate.startDate + "T00:00:00"))]);

  for (const [k, v] of infoRows) {
    const r = wsSumm.addRow([k, v]);
    r.getCell(1).font = { bold: true, color: { argb: b.headerBg }, size: 10 };
    r.height = 16;
  }

  wsSumm.addRow([]);
  const costHdr = wsSumm.addRow(["Category", "Total"]);
  styleHeader(costHdr, b);

  const summRowNums: number[] = [];

  function addSummaryRow(label: string, formula: string) {
    const r = wsSumm.addRow([label, null]);
    r.getCell(2).value = { formula };
    r.getCell(2).numFmt = '#,##0.00 "€"';
    styleDataRow(r, summRowNums.length % 2 === 1, b);
    summRowNums.push(r.number);
  }

  if (effortLabel) {
    if (effortBothTypes && effortTypeColLetter) {
      // Both required + optional on one Effort sheet — use SUMIF to split
      const typeCol = `'${effortLabel}'!${effortTypeColLetter}:${effortTypeColLetter}`;
      const costCol = `'${effortLabel}'!${effortTotalCostColLetter}:${effortTotalCostColLetter}`;
      if (includeRequired) {
        addSummaryRow("Required Effort", `SUMIF(${typeCol},"Required",${costCol})`);
      }
      if (includeOptional) {
        addSummaryRow("Optional Effort", `SUMIF(${typeCol},"Optional",${costCol})`);
      }
    } else {
      // Single-type sheet — reference the total cell directly
      const label = includeRequired ? "Required Effort" : "Optional Effort";
      addSummaryRow(label, `'${effortLabel}'!${effortTotalCostColLetter}${effortTotalRowNum}`);
    }
  }

  addSummaryRow("Licensing", `Licensing!G${licTotalRow.number}`);

  wsSumm.addRow([]);
  const grandRow = wsSumm.addRow(["Grand Total", null]);
  if (summRowNums.length > 0) {
    grandRow.getCell(2).value = { formula: `SUM(B${summRowNums[0]}:B${summRowNums[summRowNums.length - 1]})` };
  }
  grandRow.getCell(2).numFmt = '#,##0.00 "€"';
  styleTotalRow(grandRow, b);

  // ── Gantt sheet ───────────────────────────────────────────────────────────────
  const projectStart = estimate.startDate
    ? (() => {
        const d = new Date(estimate.startDate + "T00:00:00");
        while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
        return d;
      })()
    : null;

  const sortedMs = [...estimate.milestones].sort((a, b) => a.order - b.order);
  const autoStartMap = new Map<string, number>();
  let cursor = 0;
  for (const m of sortedMs) {
    const mStart = cursor;
    let mEnd = mStart;
    for (const act of [...m.activities].sort((a, b) => a.order - b.order)) {
      autoStartMap.set(act.id, mStart);
      const dur = act.ganttDuration ?? (act.allocations.length > 0 ? Math.max(...act.allocations.map((al) => al.days)) : 1);
      mEnd = Math.max(mEnd, mStart + dur);
    }
    cursor = mEnd;
  }

  const wsGantt = wb.addWorksheet("Gantt", { views: [{ showGridLines: false }] });
  const hasDates = !!projectStart;
  wsGantt.columns = [
    { key: "milestone", width: 24 },
    { key: "activity",  width: 32 },
    { key: "type",      width: 11 },
    { key: "offset",    width: 14 },
    { key: "duration",  width: 16 },
    ...(hasDates ? [{ key: "start", width: 14 }, { key: "end", width: 14 }] : []),
  ];

  const ganttTitle = wsGantt.addRow([`${b.name}  ·  ${estimate.name}  ·  Gantt`]);
  wsGantt.mergeCells(`A${ganttTitle.number}:${hasDates ? "G" : "E"}${ganttTitle.number}`);
  styleTitleRow(ganttTitle, b);
  if (projectStart) {
    const meta = wsGantt.addRow([`Project Start: ${fmtDate(projectStart)}`]);
    wsGantt.mergeCells(`A${meta.number}:${hasDates ? "G" : "E"}${meta.number}`);
    meta.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.headerBg } };
      cell.font = { color: { argb: "FFCCCCCC" }, size: 9 };
      cell.alignment = { indent: 1 };
    });
    meta.height = 15;
  }
  wsGantt.addRow([]);

  const ganttHdr = wsGantt.addRow([
    "Milestone", "Activity", "Type", "Offset (wd)", "Duration (wd)",
    ...(hasDates ? ["Start Date", "End Date"] : []),
  ]);
  styleHeader(ganttHdr, b);

  let ganttIdx = 0;
  for (const m of sortedMs) {
    const acts = [...m.activities].sort((a, b) => a.order - b.order);
    if (acts.length === 0) continue;

    const mRow = wsGantt.addRow([m.name]);
    wsGantt.mergeCells(`A${mRow.number}:${hasDates ? "G" : "E"}${mRow.number}`);
    styleMilestoneRow(mRow, b);

    for (const act of acts) {
      const offset   = act.ganttOffset   ?? autoStartMap.get(act.id) ?? 0;
      const duration = act.ganttDuration ?? (act.allocations.length > 0 ? Math.max(...act.allocations.map((al) => al.days)) : 1);
      const row: (string | number)[] = [
        "", act.name, act.isOptional ? "Optional" : "Required", offset, duration,
      ];
      if (hasDates && projectStart) {
        const calStart = addWorkingDays(projectStart, offset);
        const calEnd   = addWorkingDays(calStart, duration - 1);
        row.push(fmtDate(calStart), fmtDate(calEnd));
      }
      const r = wsGantt.addRow(row);
      styleDataRow(r, ganttIdx % 2 === 1, b);
      ganttIdx++;
    }
  }

  // ── Serialize ────────────────────────────────────────────────────────────────
  const buffer = await wb.xlsx.writeBuffer();
  const filename = `${estimate.name.replace(/[^a-z0-9]/gi, "_")}_estimate.xlsx`;

  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
