"use client";

import { useMemo, useState, useRef, useEffect } from "react";

// ── Public types ──────────────────────────────────────────────────────────────
export type GanttActivity = {
  id: string; name: string; order: number;
  isOptional: boolean;
  allocations: { days: number }[];
  ganttOffset?: number | null;
  ganttDuration?: number | null;
};
export type GanttMilestone = {
  id: string; name: string; order: number;
  activities: GanttActivity[];
};

// ── Brand ─────────────────────────────────────────────────────────────────────
const YELLOW    = "#F59E0B";
const DARK      = "#1E293B";
const ORANGE    = "#B45309";
const PALE      = "#FFF9E6";   // very light yellow for alt rows

// ── View modes ────────────────────────────────────────────────────────────────
type ViewMode = "months" | "weeks" | "days" | "quarters";

const MONTH_PX   = 110;
const QUARTER_PX = 160;

const MODE_DAY_PX: Record<ViewMode, number> = {
  months:   MONTH_PX / 21,        // ~21 working days/month
  weeks:    8,
  days:     32,
  quarters: QUARTER_PX / 65,
};

// ── Layout ────────────────────────────────────────────────────────────────────
const LABEL_W     = 220;
const ROW_H       = 44;           // activity / milestone-summary row
const M_HDR_H     = 26;           // milestone section separator (days/weeks/quarters)
const HDR_H       = 38;           // top header
const HDR_SUB_H   = 20;           // sub-header (only in days/weeks/quarters)
const BAR_H       = 22;
const RESIZE_W    = 7;

// ── Date helpers ──────────────────────────────────────────────────────────────
function nextWorkday(d: Date): Date {
  const r = new Date(d);
  while (r.getDay() === 0 || r.getDay() === 6) r.setDate(r.getDate() + 1);
  return r;
}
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
function workingDayToDate(start: Date, offset: number): Date {
  return offset === 0 ? new Date(start) : addWorkingDays(start, offset);
}
function calDaysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}
function autoDuration(act: GanttActivity): number {
  return act.allocations.length > 0 ? Math.max(...act.allocations.map((a) => a.days)) : 1;
}
function fmtShort(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// ── Quarter helpers ───────────────────────────────────────────────────────────
function quarterStart(d: Date) { return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1); }
function quarterEnd(d: Date)   { return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 0); }
function quarterKey(d: Date)   { return `${d.getFullYear()}-${Math.floor(d.getMonth() / 3)}`; }
function quarterLabel(d: Date) { return `Q${Math.floor(d.getMonth() / 3) + 1}`; }
function buildQuarterList(from: Date, to: Date): Date[] {
  const list: Date[] = [];
  const cur = quarterStart(from);
  const end = quarterStart(to);
  while (cur <= end) { list.push(new Date(cur)); cur.setMonth(cur.getMonth() + 3); }
  return list;
}

// ── Month helpers ─────────────────────────────────────────────────────────────
function monthStart(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function buildMonthList(from: Date, to: Date): Date[] {
  const list: Date[] = [];
  const cur = monthStart(from);
  const end = monthStart(to);
  while (cur <= end) { list.push(new Date(cur)); cur.setMonth(cur.getMonth() + 1); }
  return list;
}
function monthDays(m: Date) { return new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(); }
function makeMonthToPx(startDate: Date, months: Date[]) {
  const mMap = new Map(months.map((m, i) => [`${m.getFullYear()}-${m.getMonth()}`, i]));
  return function toPx(wdOffset: number): number {
    const cal = workingDayToDate(startDate, wdOffset);
    const ms = monthStart(cal);
    const idx = mMap.get(`${ms.getFullYear()}-${ms.getMonth()}`) ?? 0;
    const dayInM = cal.getDate() - 1;
    return idx * MONTH_PX + (dayInM / monthDays(ms)) * MONTH_PX;
  };
}

// ── Header cell type ──────────────────────────────────────────────────────────
type HCell = { label: string; widthPx: number; accent?: boolean; sub?: boolean };

interface ViewConfig {
  toPx:       (wd: number) => number;
  dayPx:      number;
  totalPx:    number;
  headerRows: HCell[][];   // 1 or 2 rows
  months?:    Date[];      // only set in months mode
}

// ── Build view config ─────────────────────────────────────────────────────────
function buildViewConfig(
  mode: ViewMode,
  startDate: Date,
  totalWorkingDays: number,
  endCalDate: Date,
): ViewConfig {
  // ── months ─────────────────────────────────────────────────────────────────
  if (mode === "months") {
    const months = buildMonthList(startDate, endCalDate);
    const toPx   = makeMonthToPx(startDate, months);
    const totalPx = months.length * MONTH_PX;
    // Single-row header: month abbrev + year on the bottom
    const cells: HCell[] = months.map((m) => ({
      label:   m.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
      widthPx: MONTH_PX,
      accent:  true,
    }));
    return { toPx, dayPx: MODE_DAY_PX.months, totalPx, headerRows: [cells], months };
  }

  // ── quarters ───────────────────────────────────────────────────────────────
  if (mode === "quarters") {
    const quarters = buildQuarterList(startDate, endCalDate);
    const qMap     = new Map(quarters.map((q, i) => [quarterKey(q), i]));
    function toPx(wd: number): number {
      const cal = workingDayToDate(startDate, wd);
      const qs  = quarterStart(cal);
      const qe  = quarterEnd(cal);
      const idx = qMap.get(quarterKey(qs)) ?? 0;
      const dayInQ = calDaysBetween(qs, cal);
      const totalInQ = calDaysBetween(qs, qe) + 1;
      return idx * QUARTER_PX + (dayInQ / totalInQ) * QUARTER_PX;
    }
    const years: HCell[] = [];
    for (const q of quarters) {
      const yr = String(q.getFullYear());
      if (!years.length || years[years.length - 1].label !== yr)
        years.push({ label: yr, widthPx: QUARTER_PX });
      else
        years[years.length - 1].widthPx += QUARTER_PX;
    }
    const qCells: HCell[] = quarters.map((q) => ({ label: quarterLabel(q), widthPx: QUARTER_PX, accent: true }));
    return { toPx, dayPx: MODE_DAY_PX.quarters, totalPx: quarters.length * QUARTER_PX, headerRows: [years, qCells] };
  }

  // ── days / weeks ───────────────────────────────────────────────────────────
  const dp = MODE_DAY_PX[mode];
  const wdays: { date: Date; isMonday: boolean }[] = [];
  const d = new Date(startDate);
  while (wdays.length < totalWorkingDays + 4) {
    if (d.getDay() !== 0 && d.getDay() !== 6)
      wdays.push({ date: new Date(d), isMonday: d.getDay() === 1 });
    d.setDate(d.getDate() + 1);
  }
  const monthCells: HCell[] = [];
  for (const wd of wdays) {
    const lbl = wd.date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    if (!monthCells.length || monthCells[monthCells.length - 1].label !== lbl)
      monthCells.push({ label: lbl, widthPx: dp });
    else
      monthCells[monthCells.length - 1].widthPx += dp;
  }
  if (mode === "weeks") {
    const weekCells: HCell[] = [];
    for (let i = 0; i < wdays.length; i += 5) {
      weekCells.push({ label: String(wdays[i].date.getDate()), widthPx: Math.min(5, wdays.length - i) * dp, accent: true });
    }
    return {
      toPx: (n) => n * dp, dayPx: dp,
      totalPx: wdays.length * dp,
      headerRows: [monthCells, weekCells],
    };
  }
  const dayCells: HCell[] = wdays.map((w) => ({
    label: w.isMonday ? String(w.date.getDate()) : "",
    widthPx: dp, accent: w.isMonday,
  }));
  return { toPx: (n) => n * dp, dayPx: dp, totalPx: wdays.length * dp, headerRows: [monthCells, dayCells] };
}

// ── Schedule ──────────────────────────────────────────────────────────────────
interface ScheduledRow {
  act:           GanttActivity;
  milestoneId:   string;
  milestoneName: string;
  milestoneIdx:  number;
  autoStart:     number;
}
interface MilestoneSpan {
  id:    string;
  name:  string;
  idx:   number;
  start: number;  // min effective start
  end:   number;  // max effective end
  rows:  ScheduledRow[];
}

function buildSchedule(milestones: GanttMilestone[]): ScheduledRow[] {
  const sorted = [...milestones].sort((a, b) => a.order - b.order);
  const rows: ScheduledRow[] = [];
  let cursor = 0;
  for (let mi = 0; mi < sorted.length; mi++) {
    const m = sorted[mi];
    const mStart = cursor;
    let   mEnd   = mStart;
    for (const act of [...m.activities].sort((a, b) => a.order - b.order)) {
      rows.push({ act, milestoneId: m.id, milestoneName: m.name, milestoneIdx: mi, autoStart: mStart });
      mEnd = Math.max(mEnd, mStart + (act.ganttDuration ?? autoDuration(act)));
    }
    cursor = mEnd;
  }
  return rows;
}

function groupByMilestone(rows: ScheduledRow[], effectiveStart: (r: ScheduledRow) => number, effectiveDuration: (r: ScheduledRow) => number): MilestoneSpan[] {
  const spans: MilestoneSpan[] = [];
  for (const row of rows) {
    const last = spans[spans.length - 1];
    if (last?.id === row.milestoneId) {
      last.rows.push(row);
      const s = effectiveStart(row);
      const e = s + effectiveDuration(row);
      if (s < last.start) last.start = s;
      if (e > last.end)   last.end   = e;
    } else {
      const s = effectiveStart(row);
      const e = s + effectiveDuration(row);
      spans.push({ id: row.milestoneId, name: row.milestoneName, idx: row.milestoneIdx, start: s, end: e, rows: [row] });
    }
  }
  return spans;
}

// ── Drag state ────────────────────────────────────────────────────────────────
interface DragState { type: "move" | "resize"; actId: string; startX: number; origStart: number; origDuration: number; }

// ── Component ─────────────────────────────────────────────────────────────────
export function GanttChart({
  milestones,
  startDateStr,
  estimateName,
  onStartDateChange,
  onSaveGantt,
  onResetGantt,
  onRenameActivity,
  onRenameMilestone,
  onToggleOptional,
}: {
  milestones:           GanttMilestone[];
  startDateStr:         string;
  estimateName?:        string;
  onStartDateChange:    (d: string) => void;
  onSaveGantt:          (actId: string, offset: number, duration: number) => void;
  onResetGantt:         (actId: string) => void;
  onRenameActivity?:    (actId: string, name: string) => void;
  onRenameMilestone?:   (msId: string, name: string) => void;
  onToggleOptional?:    (actId: string) => void;
}) {
  const [viewMode, setViewMode]       = useState<ViewMode>("months");
  const [dragPreview, setDragPreview] = useState<{ actId: string; start: number; duration: number } | null>(null);
  const [editingId, setEditingId]     = useState<string | null>(null);   // activity or milestone id being name-edited
  const [editPanel, setEditPanel]     = useState<{ actId: string; offset: number; duration: number } | null>(null);
  const dragRef     = useRef<DragState | null>(null);
  const previewRef  = useRef<typeof dragPreview>(null);
  const onSaveRef   = useRef(onSaveGantt);
  useEffect(() => { onSaveRef.current = onSaveGantt; }, [onSaveGantt]);

  const startDate = useMemo(() => nextWorkday(new Date(startDateStr + "T00:00:00")), [startDateStr]);
  const scheduled = useMemo(() => buildSchedule(milestones), [milestones]);

  function effectiveStart(row: ScheduledRow): number {
    if (dragPreview?.actId === row.act.id) return dragPreview.start;
    return row.act.ganttOffset ?? row.autoStart;
  }
  function effectiveDuration(row: ScheduledRow): number {
    if (dragPreview?.actId === row.act.id) return dragPreview.duration;
    return row.act.ganttDuration ?? autoDuration(row.act);
  }

  const totalWorkingDays = useMemo(() => {
    if (!scheduled.length) return 30;
    return Math.max(...scheduled.map((r) => effectiveStart(r) + effectiveDuration(r))) + 10;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduled, dragPreview]);

  const endCalDate = useMemo(() => addWorkingDays(startDate, totalWorkingDays), [startDate, totalWorkingDays]);

  const viewCfg = useMemo(
    () => buildViewConfig(viewMode, startDate, totalWorkingDays, endCalDate),
    [viewMode, startDate, totalWorkingDays, endCalDate],
  );
  const { toPx, dayPx, totalPx, headerRows } = viewCfg;

  const milestoneSpans = useMemo(
    () => groupByMilestone(scheduled, effectiveStart, effectiveDuration),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scheduled, dragPreview],
  );

  // Today column (for months mode)
  const todayMonthKey = `${new Date().getFullYear()}-${new Date().getMonth()}`;

  // ── Drag ───────────────────────────────────────────────────────────────────
  function startDrag(type: "move" | "resize", actId: string, start: number, dur: number, e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    dragRef.current = { type, actId, startX: e.clientX, origStart: start, origDuration: dur };
    function onMove(ev: MouseEvent) {
      if (!dragRef.current) return;
      const { type, actId, startX, origStart, origDuration } = dragRef.current;
      const delta = Math.round((ev.clientX - startX) / dayPx);
      const next = type === "move"
        ? { actId, start: Math.max(0, origStart + delta), duration: origDuration }
        : { actId, start: origStart, duration: Math.max(1, origDuration + delta) };
      previewRef.current = next;
      setDragPreview(next);
    }
    function onUp() {
      if (previewRef.current) onSaveRef.current(previewRef.current.actId, previewRef.current.start, previewRef.current.duration);
      previewRef.current = null; setDragPreview(null); dragRef.current = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    }
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  // ── Canvas rendering ────────────────────────────────────────────────────────
  function renderToDataUrl(withBrandedHeader: boolean, exportBrand: "midnight" | "meadow" = "midnight"): string {
    const SCALE = 2;
    const P = 20;
    const BRAND_H = withBrandedHeader ? 52 : 0;
    const isMonths = viewMode === "months";
    const hdrTotalH = isMonths ? HDR_H : HDR_H + HDR_SUB_H;
    const rowCount  = isMonths
      ? milestoneSpans.length
      : milestoneSpans.reduce((s, ms) => s + 1 + ms.rows.length, 0);
    const W = LABEL_W + totalPx + P * 2;
    const H = BRAND_H + P + hdrTotalH + rowCount * ROW_H + P + 30;

    const canvas = document.createElement("canvas");
    canvas.width  = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // ── Branded header strip ──────────────────────────────────────────────────
    if (withBrandedHeader) {
      const LX = P;
      if (exportBrand === "meadow") {
        const MEADOW_GREEN = "#10B981";
        ctx.fillStyle = MEADOW_GREEN;
        ctx.fillRect(0, 0, W, BRAND_H);

        // Logotype box
        const LY = (BRAND_H - 28) / 2;
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillRect(LX, LY, 28, 28);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 16px Arial,sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("M", LX + 14, LY + 20);

        // Brand name
        ctx.textAlign = "left";
        ctx.font = "bold 13px Arial,sans-serif";
        ctx.fillText("Meadow", LX + 36, BRAND_H / 2 + 2);

        // Separator
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.fillRect(LX + 36 + 52, BRAND_H * 0.3, 1, BRAND_H * 0.4);

        // Estimate name
        if (estimateName) {
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.font = "13px Arial,sans-serif";
          ctx.fillText(`${estimateName} · Gantt`, LX + 36 + 64, BRAND_H / 2 + 2);
        }

        // Date
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.font = "10px Arial,sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(new Date().toLocaleDateString("it-IT"), W - P, BRAND_H / 2 + 2);
      } else {
        // Midnight
        ctx.fillStyle = DARK;
        ctx.fillRect(0, 0, W, BRAND_H);

        // Amber square logo bg
        const LY = (BRAND_H - 28) / 2;
        ctx.fillStyle = YELLOW;
        ctx.fillRect(LX, LY, 28, 28);
        // Triangle
        ctx.fillStyle = DARK;
        ctx.beginPath();
        ctx.moveTo(LX + 14, LY + 4);
        ctx.lineTo(LX + 25, LY + 24);
        ctx.lineTo(LX + 3, LY + 24);
        ctx.closePath();
        ctx.fill();

        // Brand name
        ctx.fillStyle = YELLOW;
        ctx.font = "bold 13px Arial,sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("Midnight", LX + 36, BRAND_H / 2 + 2);

        // Separator
        ctx.fillStyle = "rgba(255,255,255,0.15)";
        ctx.fillRect(LX + 36 + 90, BRAND_H * 0.3, 1, BRAND_H * 0.4);

        // Estimate name
        if (estimateName) {
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.font = "13px Arial,sans-serif";
          ctx.fillText(`${estimateName} · Gantt`, LX + 36 + 102, BRAND_H / 2 + 2);
        }

        // Date on the right
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.font = "10px Arial,sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(new Date().toLocaleDateString("it-IT"), W - P, BRAND_H / 2 + 2);
      }
    }

    const ox = P, oy = BRAND_H + P;

    function drawChartHeader() {
      ctx.fillStyle = DARK;
      ctx.fillRect(ox, oy, LABEL_W, HDR_H);
      ctx.fillStyle = YELLOW;
      ctx.font = "bold 11px Arial,sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("TASK", ox + 16, oy + HDR_H / 2 + 4);

      let hx = ox + LABEL_W;
      for (const cell of headerRows[0]) {
        ctx.fillStyle = YELLOW;
        ctx.fillRect(hx, oy, cell.widthPx, HDR_H);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px Arial,sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(cell.label, hx + cell.widthPx / 2, oy + HDR_H / 2 + 4);
        hx += cell.widthPx;
      }

      if (!isMonths && headerRows[1]) {
        hx = ox + LABEL_W;
        ctx.fillStyle = "#f9fafb";
        ctx.fillRect(ox + LABEL_W, oy + HDR_H, totalPx, HDR_SUB_H);
        for (const cell of headerRows[1]) {
          if (cell.label) {
            ctx.fillStyle = "#374151";
            ctx.font = "8px Arial,sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(cell.label, hx + cell.widthPx / 2, oy + HDR_H + HDR_SUB_H - 5);
          }
          hx += cell.widthPx;
        }
      }
    }

    function roundRect(x: number, y: number, w: number, h: number, r: number) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    drawChartHeader();
    let rowY = oy + hdrTotalH;

    for (let si = 0; si < milestoneSpans.length; si++) {
      const span = milestoneSpans[si];
      const isAlt = si % 2 === 1;

      if (isMonths) {
        ctx.fillStyle = isAlt ? PALE : "#ffffff";
        ctx.fillRect(ox, rowY, LABEL_W + totalPx, ROW_H);
        ctx.fillStyle = DARK;
        ctx.font = "bold 10px Arial,sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(span.name, ox + 16, rowY + ROW_H / 2 + 4, LABEL_W - 20);
        if (span.end > span.start) {
          const bLeft  = ox + LABEL_W + toPx(span.start);
          const bRight = ox + LABEL_W + toPx(span.end);
          ctx.fillStyle = YELLOW;
          roundRect(bLeft, rowY + (ROW_H - BAR_H) / 2, Math.max(bRight - bLeft, 8), BAR_H, 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = "#f1f5f9";
        ctx.fillRect(ox, rowY, LABEL_W + totalPx, M_HDR_H);
        ctx.fillStyle = YELLOW;
        ctx.fillRect(ox, rowY, 3, M_HDR_H);
        ctx.fillStyle = DARK;
        ctx.font = "bold 9px Arial,sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(span.name, ox + 10, rowY + M_HDR_H / 2 + 3, LABEL_W - 14);
        rowY += M_HDR_H;
        for (let ri = 0; ri < span.rows.length; ri++) {
          const row = span.rows[ri];
          const start = effectiveStart(row);
          const dur   = effectiveDuration(row);
          ctx.fillStyle = ri % 2 === 0 ? "#ffffff" : PALE;
          ctx.fillRect(ox, rowY, LABEL_W + totalPx, ROW_H);
          ctx.fillStyle = "#374151";
          ctx.font = "9px Arial,sans-serif";
          ctx.fillText(row.act.name, ox + 24, rowY + ROW_H / 2 + 3, LABEL_W - 28);
          const bLeft  = ox + LABEL_W + toPx(start);
          const bRight = ox + LABEL_W + toPx(start + dur);
          ctx.fillStyle = row.act.isOptional ? "#FFDB80" : YELLOW;
          roundRect(bLeft, rowY + (ROW_H - BAR_H) / 2, Math.max(bRight - bLeft, 8), BAR_H, 2);
          ctx.fill();
          rowY += ROW_H;
        }
        continue;
      }

      ctx.strokeStyle = "#e5e7eb";
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(ox, rowY + ROW_H);
      ctx.lineTo(ox + LABEL_W + totalPx, rowY + ROW_H);
      ctx.stroke();
      rowY += ROW_H;
    }

    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 0.5;
    ctx.setLineDash([4, 4]);
    let gx = ox + LABEL_W;
    for (const cell of headerRows[0]) {
      gx += cell.widthPx;
      ctx.beginPath();
      ctx.moveTo(gx, oy + hdrTotalH);
      ctx.lineTo(gx, rowY);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    ctx.strokeStyle = "#d1d5db";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, LABEL_W + totalPx, hdrTotalH + (rowY - (oy + hdrTotalH)));

    return canvas.toDataURL("image/png");
  }

  function exportToPng(exportBrand: "midnight" | "meadow" = "midnight") {
    const url = renderToDataUrl(true, exportBrand);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gantt-${exportBrand}-${startDateStr}.png`;
    a.click();
  }

  if (milestones.every((m) => m.activities.length === 0)) {
    return <p className="py-12 text-center text-gray-400">Aggiungi attività ai milestone per visualizzare il Gantt.</p>;
  }

  const endDate = addWorkingDays(startDate, totalWorkingDays - 8);
  const isMonths = viewMode === "months";
  const hdrTotalH = isMonths ? HDR_H : HDR_H + HDR_SUB_H;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="select-none font-[Arial,sans-serif]">
      {/* Controls */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Project start</label>
          <input type="date" value={startDateStr} onChange={(e) => onStartDateChange(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
        </div>
        <span className="text-xs text-gray-500">
          ends <span className="font-medium text-gray-700">{fmtShort(endDate)}</span>
        </span>

        <div className="ml-auto flex items-center gap-1 rounded-lg p-1 border border-gray-200 bg-white">
          {(["months", "weeks", "days", "quarters"] as ViewMode[]).map((m) => (
            <button key={m} onClick={() => setViewMode(m)}
              className="px-3 py-1 rounded-md text-xs font-semibold transition-all"
              style={viewMode === m
                ? { backgroundColor: YELLOW, color: DARK }
                : { color: "#6b7280", backgroundColor: "transparent" }}>
              {m === "months" ? "Months" : m === "weeks" ? "Weeks" : m === "days" ? "Days" : "Quarters"}
            </button>
          ))}
        </div>

        {/* PNG export — two theme options */}
        <div className="flex rounded-lg overflow-hidden border border-gray-300 shadow-sm">
          <button onClick={() => exportToPng("midnight")}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 border-r border-gray-200">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: "#F59E0B" }} />
            PNG
          </button>
          <button onClick={() => exportToPng("meadow")}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: "#10B981" }} />
            PNG
          </button>
        </div>

        <span className="text-xs text-gray-400 hidden xl:block">Drag to move · drag edge to resize · dbl-click to reset</span>
      </div>

      {/* Chart */}
      <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm">
        <div className="overflow-x-auto">
          <div style={{ minWidth: LABEL_W + totalPx }}>

            {/* ── Header ────────────────────────────────────────────────── */}
            <div className="flex" style={{ height: HDR_H }}>
              {/* TASK label */}
              <div style={{ width: LABEL_W, minWidth: LABEL_W, backgroundColor: DARK }}
                className="shrink-0 flex items-center px-4">
                <span className="text-xs font-bold tracking-widest uppercase" style={{ color: YELLOW }}>TASK</span>
              </div>
              {/* Month/top cells */}
              {headerRows[0].map((cell, i) => {
                const isToday = isMonths && viewCfg.months
                  ? `${viewCfg.months[i]?.getFullYear()}-${viewCfg.months[i]?.getMonth()}` === todayMonthKey
                  : false;
                return (
                  <div key={i} style={{ width: cell.widthPx, backgroundColor: isToday ? "#E6A800" : YELLOW }}
                    className="shrink-0 flex items-center justify-center border-l border-yellow-400/30">
                    <span className="text-xs font-bold text-white tracking-wider">{cell.label}</span>
                  </div>
                );
              })}
            </div>

            {/* Sub-header (days/weeks/quarters only) */}
            {!isMonths && headerRows[1] && (
              <div className="flex border-b border-gray-200" style={{ height: HDR_SUB_H }}>
                <div style={{ width: LABEL_W, minWidth: LABEL_W }}
                  className="shrink-0 bg-gray-50 border-r border-gray-200" />
                {headerRows[1].map((cell, i) => (
                  <div key={i} style={{ width: cell.widthPx }}
                    className={`shrink-0 flex items-center justify-center bg-gray-50 border-r text-[9px] ${cell.accent ? "border-r-gray-300 font-semibold text-gray-600" : "border-r-gray-100 text-gray-300"}`}>
                    {cell.label}
                  </div>
                ))}
              </div>
            )}

            {/* ── Rows ──────────────────────────────────────────────────── */}
            {isMonths
              ? milestoneSpans.map((span, si) => (
                  <MonthRow key={span.id}
                    span={span} toPx={toPx} startDate={startDate}
                    headerCells={headerRows[0]} totalPx={totalPx}
                    isAlt={si % 2 === 1} todayMonthKey={todayMonthKey}
                    months={viewCfg.months}
                    onRename={onRenameMilestone ? (name) => onRenameMilestone(span.id, name) : undefined}
                    onDrag={(e) => {
                      // In months mode drag the activity with the longest span (or first)
                      const mainAct = span.rows.reduce((a, b) =>
                        effectiveDuration(a) >= effectiveDuration(b) ? a : b
                      );
                      startDrag("move", mainAct.act.id, span.start, span.end - span.start, e);
                    }}
                    onResize={(e) => {
                      const mainAct = span.rows.reduce((a, b) =>
                        effectiveDuration(a) >= effectiveDuration(b) ? a : b
                      );
                      startDrag("resize", mainAct.act.id, span.start, span.end - span.start, e);
                    }}
                    onReset={() => span.rows.forEach((r) => onResetGantt(r.act.id))}
                    isDragging={span.rows.some((r) => dragPreview?.actId === r.act.id)}
                  />
                ))
              : milestoneSpans.map((span) => (
                  <div key={span.id}>
                    {/* Milestone section header */}
                    <div className="flex border-b border-gray-100" style={{ height: M_HDR_H }}>
                      <div style={{ width: LABEL_W, minWidth: LABEL_W, borderLeft: `3px solid ${YELLOW}` }}
                        className="shrink-0 bg-slate-50 px-3 flex items-center border-r border-gray-200">
                        {editingId === `ms-${span.id}` ? (
                          <input autoFocus
                            className="text-xs font-bold uppercase tracking-wide flex-1 border border-[#F59E0B] rounded px-1 py-0.5 focus:outline-none bg-white min-w-0"
                            defaultValue={span.name}
                            onBlur={(e) => { onRenameMilestone?.(span.id, e.target.value); setEditingId(null); }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { onRenameMilestone?.(span.id, e.currentTarget.value); setEditingId(null); }
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <span
                            className={`text-xs font-bold text-[#1E293B] uppercase tracking-wide truncate ${onRenameMilestone ? "cursor-pointer hover:text-[#B45309]" : ""}`}
                            onClick={() => onRenameMilestone && setEditingId(`ms-${span.id}`)}
                            title={onRenameMilestone ? "Click to rename milestone" : undefined}
                          >
                            {span.name}
                          </span>
                        )}
                      </div>
                      <div className="relative flex-1 bg-slate-50">
                        <GridLines cells={headerRows[0]} />
                      </div>
                    </div>
                    {/* Activity rows */}
                    {span.rows.map((row, ri) => {
                      const start    = effectiveStart(row);
                      const duration = effectiveDuration(row);
                      const isDrag   = dragPreview?.actId === row.act.id;
                      const isModified = row.act.ganttOffset != null || row.act.ganttDuration != null;
                      const calS = workingDayToDate(startDate, start);
                      const calE = addWorkingDays(calS, duration - 1);
                      const barLeft  = toPx(start);
                      const barWidth = Math.max(toPx(start + duration) - toPx(start) - 1, 8);

                      return (
                        <div key={row.act.id} className="flex border-b border-gray-100 group/row"
                          style={{ height: ROW_H, backgroundColor: ri % 2 === 1 ? PALE : "#fff" }}>
                          {/* Label column */}
                          <div style={{ width: LABEL_W, minWidth: LABEL_W }}
                            className="shrink-0 px-3 pl-5 flex items-center gap-1.5 border-r border-gray-200 overflow-hidden">
                            {isModified && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: ORANGE }} />}
                            {/* Optional toggle button */}
                            <button
                              className={`text-[9px] font-bold border rounded px-1 shrink-0 transition-colors ${
                                row.act.isOptional
                                  ? "text-amber-600 border-amber-300 hover:bg-amber-100"
                                  : "text-gray-300 border-gray-200 hover:border-amber-300 hover:text-amber-500"
                              }`}
                              onClick={() => onToggleOptional?.(row.act.id)}
                              title={row.act.isOptional ? "Optional — click to make required" : "Required — click to make optional"}
                            >OPT</button>
                            {/* Activity name */}
                            {editingId === row.act.id ? (
                              <input autoFocus
                                className="text-xs flex-1 border border-[#F59E0B] rounded px-1 py-0.5 focus:outline-none min-w-0 bg-white"
                                defaultValue={row.act.name}
                                onBlur={(e) => { onRenameActivity?.(row.act.id, e.target.value); setEditingId(null); }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") { onRenameActivity?.(row.act.id, e.currentTarget.value); setEditingId(null); }
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              <span
                                className={`text-xs text-gray-800 truncate flex-1 ${onRenameActivity ? "cursor-pointer hover:text-[#B45309]" : ""}`}
                                onClick={() => onRenameActivity && setEditingId(row.act.id)}
                                title={onRenameActivity ? "Click to rename" : row.act.name}
                              >
                                {row.act.name}
                              </span>
                            )}
                            {/* Offset/duration edit icon */}
                            <button
                              className="shrink-0 text-[10px] text-gray-300 hover:text-[#B45309] opacity-0 group-hover/row:opacity-100 transition-opacity"
                              title="Edit offset & duration numerically"
                              onClick={(e) => { e.stopPropagation(); setEditPanel({ actId: row.act.id, offset: start, duration }); }}
                            >✏</button>
                          </div>

                          {/* Chart column */}
                          <div className="relative flex-1">
                            <GridLines cells={headerRows[0]} />
                            {/* Edit panel popover */}
                            {editPanel?.actId === row.act.id && (
                              <div
                                style={{ position: "absolute", left: Math.max(0, barLeft), top: 2, zIndex: 30 }}
                                className="bg-white border border-[#F59E0B] rounded-lg shadow-lg px-2 py-1.5 flex items-center gap-1.5 text-xs"
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="text-gray-400">Offset</span>
                                <input type="number" min="0"
                                  value={editPanel.offset}
                                  onChange={(e) => setEditPanel((p) => p && { ...p, offset: Math.max(0, parseInt(e.target.value) || 0) })}
                                  className="w-12 border border-gray-200 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                                />
                                <span className="text-gray-400">Dur</span>
                                <input type="number" min="1"
                                  value={editPanel.duration}
                                  onChange={(e) => setEditPanel((p) => p && { ...p, duration: Math.max(1, parseInt(e.target.value) || 1) })}
                                  className="w-12 border border-gray-200 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                                />
                                <button
                                  className="px-2 py-0.5 rounded font-medium"
                                  style={{ backgroundColor: YELLOW, color: DARK }}
                                  onClick={() => { onSaveGantt(editPanel!.actId, editPanel!.offset, editPanel!.duration); setEditPanel(null); }}
                                >✓</button>
                                <button className="text-gray-400 hover:text-gray-600" onClick={() => setEditPanel(null)}>✕</button>
                              </div>
                            )}
                            <div style={{
                              position: "absolute",
                              left: barLeft, width: barWidth,
                              top: (ROW_H - BAR_H) / 2, height: BAR_H,
                              backgroundColor: row.act.isOptional ? "#FFDB80" : YELLOW,
                              borderRadius: 3,
                              cursor: isDrag ? "grabbing" : "grab",
                              opacity: isDrag ? 0.85 : 1,
                              boxShadow: isModified ? `0 0 0 1.5px ${ORANGE}` : "none",
                              zIndex: isDrag ? 10 : 1,
                              display: "flex", alignItems: "center",
                            }}
                            title={`${row.act.name}\n${fmtShort(calS)} → ${fmtShort(calE)} (${duration}d)`}
                            onMouseDown={(e) => startDrag("move", row.act.id, start, duration, e)}
                            onDoubleClick={() => onResetGantt(row.act.id)}>
                              {barWidth > 28 && (
                                <span className="text-[9px] font-semibold pl-2 truncate select-none pointer-events-none" style={{ color: DARK }}>
                                  {duration}d
                                </span>
                              )}
                              <div style={{ width: RESIZE_W, height: BAR_H, cursor: "ew-resize", marginLeft: "auto", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                                onMouseDown={(e) => { e.stopPropagation(); startDrag("resize", row.act.id, start, duration, e); }}>
                                <div style={{ width: 2, height: 10, backgroundColor: `${DARK}50`, borderRadius: 1 }} />
                              </div>
                            </div>
                            {isDrag && (
                              <div style={{ position: "absolute", left: barLeft, top: ROW_H - 4, zIndex: 20 }}
                                className="bg-gray-900 text-white text-[10px] px-2 py-0.5 rounded whitespace-nowrap pointer-events-none">
                                {fmtShort(calS)} → {fmtShort(calE)} · {duration}d
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-3 text-xs text-gray-500">
        {milestoneSpans.map((s) => (
          <div key={s.id} className="flex items-center gap-1.5">
            <span className="w-3 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: YELLOW }} />
            {s.name}
          </div>
        ))}
        <div className="flex items-center gap-1.5 text-gray-400">
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: ORANGE }} />
          Posizionato manualmente (dbl-click per reset)
        </div>
      </div>
    </div>
  );
}

// ── MonthRow (one row per milestone in months view) ───────────────────────────
function MonthRow({
  span, toPx, startDate, headerCells, totalPx, isAlt,
  todayMonthKey, months, onDrag, onResize, onReset, isDragging, onRename,
}: {
  span:          MilestoneSpan;
  toPx:          (n: number) => number;
  startDate:     Date;
  headerCells:   HCell[];
  totalPx:       number;
  isAlt:         boolean;
  todayMonthKey: string;
  months?:       Date[];
  onDrag:        (e: React.MouseEvent) => void;
  onResize:      (e: React.MouseEvent) => void;
  onReset:       () => void;
  isDragging:    boolean;
  onRename?:     (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const barLeft  = toPx(span.start);
  const barRight = toPx(span.end);
  const barWidth = Math.max(barRight - barLeft - 1, 10);
  const calS = workingDayToDate(startDate, span.start);
  const calE = addWorkingDays(calS, span.end - span.start - 1);

  return (
    <div className="flex border-b" style={{ height: ROW_H, borderColor: "rgba(0,0,0,0.06)", backgroundColor: isAlt ? PALE : "#fff" }}>
      {/* Task name */}
      <div style={{ width: LABEL_W, minWidth: LABEL_W }}
        className="shrink-0 flex items-center px-4 border-r border-gray-200 overflow-hidden">
        {editing ? (
          <input autoFocus
            className="text-sm font-bold flex-1 border border-[#F59E0B] rounded px-1 py-0.5 focus:outline-none min-w-0 bg-white"
            defaultValue={span.name}
            onBlur={(e) => { onRename?.(e.target.value); setEditing(false); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { onRename?.(e.currentTarget.value); setEditing(false); }
              if (e.key === "Escape") setEditing(false);
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className={`text-sm font-bold text-gray-900 leading-snug truncate ${onRename ? "cursor-pointer hover:text-[#B45309]" : ""}`}
            onClick={() => onRename && setEditing(true)}
            title={onRename ? "Click to rename" : undefined}
          >{span.name}</span>
        )}
      </div>

      {/* Grid + bar */}
      <div className="relative flex-1">
        {/* Today highlight */}
        {months && months.map((m, i) => {
          const key = `${m.getFullYear()}-${m.getMonth()}`;
          if (key !== todayMonthKey) return null;
          return (
            <div key="today" style={{
              position: "absolute", left: i * MONTH_PX, width: MONTH_PX,
              top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.04)",
              pointerEvents: "none",
            }} />
          );
        })}

        {/* Dashed month gridlines */}
        {headerCells.map((_, i) => i > 0 && (
          <div key={i} style={{
            position: "absolute", left: i * MONTH_PX, top: 4, bottom: 4,
            width: 1, borderLeft: "1.5px dashed rgba(0,0,0,0.13)",
            pointerEvents: "none",
          }} />
        ))}

        {/* Bar */}
        {span.end > span.start && (
          <div
            style={{
              position: "absolute",
              left: barLeft, width: barWidth,
              top: (ROW_H - BAR_H) / 2, height: BAR_H,
              backgroundColor: YELLOW,
              borderRadius: 3,
              cursor: isDragging ? "grabbing" : "grab",
              opacity: isDragging ? 0.85 : 1,
              boxShadow: isDragging ? "0 2px 8px rgba(0,0,0,0.15)" : "none",
              zIndex: 1,
              display: "flex", alignItems: "center",
            }}
            title={`${span.name}\n${fmtShort(calS)} → ${fmtShort(calE)}`}
            onMouseDown={onDrag}
            onDoubleClick={onReset}>
            {barWidth > 40 && (
              <span className="text-[10px] font-semibold pl-2.5 truncate select-none pointer-events-none" style={{ color: DARK }}>
                {fmtShort(calS)}
              </span>
            )}
            {/* Resize handle */}
            <div style={{ width: RESIZE_W, height: BAR_H, cursor: "ew-resize", marginLeft: "auto", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
              onMouseDown={(e) => { e.stopPropagation(); onResize(e); }}>
              <div style={{ width: 2, height: 10, backgroundColor: `${DARK}60`, borderRadius: 1 }} />
            </div>
          </div>
        )}

        {/* Live tooltip */}
        {isDragging && (
          <div style={{ position: "absolute", left: barLeft, top: ROW_H - 4, zIndex: 20 }}
            className="bg-gray-900 text-white text-[10px] px-2 py-0.5 rounded whitespace-nowrap pointer-events-none">
            {fmtShort(calS)} → {fmtShort(calE)}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dashed grid background (for days/weeks/quarters) ─────────────────────────
function GridLines({ cells }: { cells: HCell[] }) {
  return (
    <div className="absolute inset-0 flex pointer-events-none">
      {cells.map((cell, i) => (
        <div key={i} style={{ width: cell.widthPx }}
          className={`h-full shrink-0 border-r ${cell.accent ? "border-r-gray-200" : "border-r-gray-100"}`} />
      ))}
    </div>
  );
}
