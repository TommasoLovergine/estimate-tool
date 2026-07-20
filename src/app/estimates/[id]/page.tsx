"use client";

import { useEffect, useState, use, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { GanttChart, type GanttMilestone } from "./GanttChart";
import ShareDialog from "./ShareDialog";
import CommentsPanel from "./CommentsPanel";
import HistoryPanel from "./HistoryPanel";

type RoleType = { id: string; name: string; dailyRate: number };
type Allocation = { id: string; days: number; roleType: RoleType; roleTypeId: string };
type Activity = {
  id: string;
  name: string;
  description?: string;
  order: number;
  isOptional: boolean;
  allocations: Allocation[];
  ganttOffset?: number | null;
  ganttDuration?: number | null;
};
type Milestone = { id: string; name: string; order: number; activities: Activity[] };
type LicenseItem = {
  id: string; partner: string; product: string;
  isOptional: boolean;
  quantity: number; unitPrice: number; margin: number;
};
type BillingMilestone = {
  id: string; name: string; description?: string | null;
  percentage?: number | null; fixedAmount?: number | null;
  dueDate?: string | null; order: number;
};
type Estimate = {
  id: string; name: string; client: string;
  description?: string; notes?: string | null; status: string;
  startDate?: string | null;
  milestones: Milestone[]; licenses: LicenseItem[];
  owner?: { id: string; name: string } | null;
  members?: { role: string; user: { id: string; name: string; email: string } }[];
};

type TabKey = "effort" | "licensing" | "billing" | "summary" | "gantt" | "comments" | "history";
const TAB_KEYS: TabKey[] = ["effort", "licensing", "billing", "summary", "gantt", "comments", "history"];

// Supports deep links like /estimates/x?tab=comments (used by notifications)
function initialTab(): TabKey {
  if (typeof window !== "undefined") {
    const tab = new URLSearchParams(window.location.search).get("tab") as TabKey | null;
    if (tab && TAB_KEYS.includes(tab)) return tab;
  }
  return "effort";
}

const STATUSES = ["draft", "sent", "won", "lost"];
const fmt = (n: number) => `€${n.toLocaleString("it-IT", { maximumFractionDigits: 0 })}`;

// ─── Export Modal ──────────────────────────────────────────────────────────────
const BRAND_OPTIONS = [
  { value: "midnight", label: "Midnight", accent: "#F59E0B", dark: "#1E293B" },
  { value: "meadow",   label: "Meadow",   accent: "#10B981", dark: "#1E293B" },
] as const;
type Brand = typeof BRAND_OPTIONS[number]["value"];

function ExportModal({ estimateId, onClose }: { estimateId: string; onClose: () => void }) {
  const [includeRequired, setIncludeRequired] = useState(true);
  const [includeOptional, setIncludeOptional] = useState(true);
  const [brand, setBrand] = useState<Brand>("midnight");
  const url = `/api/export/${estimateId}?required=${includeRequired}&optional=${includeOptional}&brand=${brand}`;
  const selectedBrand = BRAND_OPTIONS.find((b) => b.value === brand)!;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-full max-w-sm shadow-xl">
        <h2 className="text-lg font-semibold mb-1">Export to Excel</h2>
        <p className="text-sm text-gray-500 mb-5">Configure your export options below.</p>

        {/* Brand selector */}
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Brand template</p>
        <div className="grid grid-cols-2 gap-2 mb-5">
          {BRAND_OPTIONS.map((b) => (
            <button key={b.value} onClick={() => setBrand(b.value)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border-2 text-sm font-medium transition-all ${brand === b.value ? "shadow-sm" : "border-gray-200 text-gray-500 hover:border-gray-300"}`}
              style={brand === b.value ? { borderColor: b.accent, backgroundColor: b.accent + "18", color: b.dark } : {}}>
              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: b.accent }} />
              {b.label}
            </button>
          ))}
        </div>

        {/* Activity filter */}
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Include activities</p>
        <div className="space-y-2 mb-6">
          {[
            { label: "Required", desc: "Must-have implementation items", val: includeRequired, set: setIncludeRequired },
            { label: "Optional", desc: "Nice-to-have or separately quoted items", val: includeOptional, set: setIncludeOptional },
          ].map(({ label, desc, val, set }) => (
            <label key={label} className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-gray-50">
              <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)}
                className="w-4 h-4" style={{ accentColor: selectedBrand.accent }} />
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-gray-400">{desc}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="flex gap-3">
          <a href={url} onClick={onClose}
            className={`flex-1 text-center py-2 rounded-lg text-sm font-semibold transition-colors ${!includeRequired && !includeOptional ? "opacity-40 pointer-events-none bg-gray-200 text-gray-400" : ""}`}
            style={includeRequired || includeOptional ? { backgroundColor: selectedBrand.accent, color: selectedBrand.dark } : {}}>
            Download Excel
          </a>
          <button onClick={onClose} className="flex-1 border border-gray-300 py-2 rounded-lg text-sm hover:bg-gray-50">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ─── Inline editable text ─────────────────────────────────────────────────────
function EditableCell({ value, onSave, className = "", placeholder = "" }: {
  value: string; onSave: (v: string) => void; className?: string; placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  function commit() { setEditing(false); if (draft !== value) onSave(draft); }
  if (editing) {
    return (
      <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(value); setEditing(false); } }}
        className={`border border-[#F59E0B] rounded px-1 py-0.5 focus:outline-none text-sm w-full ${className}`}
        placeholder={placeholder} />
    );
  }
  return (
    <span onClick={() => { setDraft(value); setEditing(true); }}
      className={`cursor-pointer hover:text-[#B45309] hover:underline decoration-dashed underline-offset-2 ${className}`}
      title="Click to edit">
      {value || <span className="text-gray-300 italic">{placeholder}</span>}
    </span>
  );
}

// ─── Inline editable day cell ─────────────────────────────────────────────────
function DayCell({ days, onSave }: { days: number; onSave: (d: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(days || ""));
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  function commit() {
    setEditing(false);
    const n = parseFloat(draft) || 0;
    if (n !== days) onSave(n);
  }
  if (editing) {
    return (
      <input ref={inputRef} type="number" min="0" step="0.5" value={draft}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(String(days || "")); setEditing(false); } }}
        className="w-14 border border-[#F59E0B] rounded px-1 py-0.5 text-center text-sm focus:outline-none" />
    );
  }
  return (
    <span onClick={() => { setDraft(String(days || "")); setEditing(true); }}
      className={`block text-center cursor-pointer rounded px-1 py-0.5 text-sm transition-colors ${days > 0 ? "font-medium text-gray-800 hover:bg-amber-50 hover:text-[#1E293B]" : "text-gray-200 hover:bg-gray-50 hover:text-gray-400"}`}
      title="Click to edit days">
      {days > 0 ? days : "–"}
    </span>
  );
}

// ─── Column picker dropdown ───────────────────────────────────────────────────
function ColumnPicker({ roleTypes, visibleIds, onChange, onRoleCreated }: {
  roleTypes: RoleType[];
  visibleIds: Set<string>;
  onChange: (ids: Set<string>) => void;
  onRoleCreated: (role: RoleType) => void;
}) {
  const [open, setOpen] = useState(false);
  const [addingRole, setAddingRole] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRate, setNewRate] = useState("");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setAddingRole(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (addingRole) nameRef.current?.focus();
  }, [addingRole]);

  function toggle(id: string) {
    const next = new Set(visibleIds);
    if (next.has(id)) { if (next.size > 1) next.delete(id); }
    else next.add(id);
    onChange(next);
  }

  async function createRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newRate) return;
    setSaving(true);
    const res = await fetch("/api/role-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName.trim(), dailyRate: parseFloat(newRate) }),
    });
    const role: RoleType = await res.json();
    onRoleCreated(role);
    // Auto-enable new column
    onChange(new Set([...visibleIds, role.id]));
    setNewName("");
    setNewRate("");
    setAddingRole(false);
    setSaving(false);
  }

  const hiddenCount = roleTypes.length - visibleIds.size;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 text-sm border rounded-lg px-3 py-1.5 transition-colors ${hiddenCount > 0 ? "border-[#F59E0B]/50 bg-amber-50 text-[#1E293B]" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"}`}
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
        </svg>
        Columns
        {hiddenCount > 0 && <span className="text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>{hiddenCount}</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg p-3 min-w-[220px]">
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-2">Professional figures</p>
          <div className="space-y-1.5">
            {roleTypes.map((r) => (
              <label key={r.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-1 py-0.5">
                <input
                  type="checkbox"
                  checked={visibleIds.has(r.id)}
                  onChange={() => toggle(r.id)}
                  className="w-3.5 h-3.5 accent-[#F59E0B]"
                />
                <span className="text-sm text-gray-700">{r.name}</span>
                <span className="ml-auto text-[11px] text-gray-400">€{r.dailyRate}/d</span>
              </label>
            ))}
          </div>

          <div className="border-t border-gray-100 mt-2 pt-2">
            {addingRole ? (
              <form onSubmit={createRole} className="space-y-1.5">
                <input
                  ref={nameRef}
                  required
                  placeholder="Role name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setAddingRole(false)}
                  className="w-full border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                />
                <div className="flex gap-1 items-center">
                  <span className="text-xs text-gray-400">€</span>
                  <input
                    required
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Day rate"
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                  />
                  <span className="text-xs text-gray-400">/d</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 rounded px-2 py-1 text-xs font-medium disabled:opacity-50" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
                  >
                    {saving ? "…" : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingRole(false)}
                    className="text-xs text-gray-400 hover:text-gray-600 px-1"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between">
                <button onClick={() => onChange(new Set(roleTypes.map((r) => r.id)))} className="text-xs text-[#B45309] hover:text-[#1E293B]">
                  Show all
                </button>
                <button
                  onClick={() => setAddingRole(true)}
                  className="text-xs text-[#B45309] hover:text-[#1E293B] font-medium flex items-center gap-1"
                >
                  + New figure
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Activity description textarea ───────────────────────────────────────────
function DescriptionRow({ colSpan, activity, onSave }: {
  colSpan: number;
  activity: Activity;
  onSave: (desc: string) => void;
}) {
  const [draft, setDraft] = useState(activity.description ?? "");
  return (
    <tr className="bg-gray-50/60">
      <td colSpan={colSpan} className="px-4 pb-3 pt-1 pl-14">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (draft !== (activity.description ?? "")) onSave(draft); }}
          placeholder="Add a description for this activity…"
          rows={2}
          className="w-full max-w-2xl text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]00 resize-none bg-white placeholder-gray-300"
        />
      </td>
    </tr>
  );
}

// ─── Billing Tab ──────────────────────────────────────────────────────────────
function BillingTab({
  milestones, grandTotal, onAdd, onUpdate, onDelete,
}: {
  milestones: BillingMilestone[];
  grandTotal: number;
  onAdd: () => void;
  onUpdate: (m: BillingMilestone) => void;
  onDelete: (id: string) => void;
}) {
  const fmt2 = (n: number) =>
    n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const totalPct  = milestones.reduce((s, m) => s + (m.percentage ?? 0), 0);
  const totalFixed = milestones.reduce((s, m) => s + (m.fixedAmount ?? 0), 0);
  const covered   = milestones.every((m) => m.fixedAmount != null && m.percentage == null)
    ? totalFixed
    : (totalPct / 100) * grandTotal;
  const remaining = grandTotal - covered;
  const pctOk     = Math.abs(totalPct - 100) < 0.01;

  return (
    <div>
      {/* Summary bar */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: "Totale offerta", value: `€ ${fmt2(grandTotal)}` },
          { label: "Totale fatturato",  value: `€ ${fmt2(covered)}`,   highlight: pctOk },
          { label: "Residuo",          value: `€ ${fmt2(remaining)}`,  warn: Math.abs(remaining) > 0.5 },
        ].map((c) => (
          <div key={c.label} className={`rounded-xl border p-4 ${c.highlight ? "border-[#F59E0B]/40 bg-amber-50" : c.warn ? "border-red-200 bg-red-50" : "border-gray-200 bg-white"}`}>
            <p className="text-xs text-gray-500 mb-1">{c.label}</p>
            <p className={`text-xl font-bold ${c.highlight ? "text-[#1E293B]" : c.warn ? "text-red-600" : "text-gray-900"}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      {milestones.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-gray-500 font-medium">Copertura %</span>
            <span className={`text-xs font-semibold ${pctOk ? "text-green-600" : "text-amber-600"}`}>
              {totalPct.toFixed(1)}% {pctOk ? "✓" : `(mancano ${(100 - totalPct).toFixed(1)}%)`}
            </span>
          </div>
          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
            {(() => {
              let offset = 0;
              return milestones.filter((m) => (m.percentage ?? 0) > 0).map((m, i) => {
                const pct = Math.min(m.percentage ?? 0, 100 - offset);
                const left = offset;
                offset += pct;
                const colors = ["#F59E0B","#B45309","#138080","#A675FF","#10B981","#6366F1"];
                return (
                  <div key={m.id} style={{ width: `${pct}%`, marginLeft: i === 0 ? `${left}%` : 0, backgroundColor: colors[i % colors.length], height: "100%", float: "left" }} />
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Milestones table */}
      {milestones.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden mb-4">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: "#1E293B" }}>
                {["#", "Nome", "Descrizione", "%", "Importo (€)", "Scadenza", ""].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-white first:text-center">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {milestones.map((m, idx) => (
                <BillingRow
                  key={m.id} index={idx + 1} item={m} grandTotal={grandTotal}
                  onUpdate={onUpdate} onDelete={onDelete}
                />
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-amber-50 border-t border-[#F59E0B]/30">
                <td />
                <td className="px-4 py-2 text-xs font-semibold text-[#1E293B]">Totale</td>
                <td />
                <td className="px-4 py-2 text-xs font-semibold text-[#1E293B]">{totalPct.toFixed(1)}%</td>
                <td className="px-4 py-2 text-xs font-semibold text-[#1E293B]">€ {fmt2(covered)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {milestones.length === 0 && (
        <div className="text-center py-16 text-gray-400 bg-white border border-gray-200 rounded-xl mb-4">
          <p className="text-base font-medium mb-1">Nessuna milestone di fatturazione</p>
          <p className="text-sm">Aggiungi le fasi di pagamento previste dal contratto.</p>
        </div>
      )}

      <button onClick={onAdd}
        className="px-4 py-2 rounded-lg text-sm font-semibold"
        style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>
        + Aggiungi milestone
      </button>
    </div>
  );
}

function BillingRow({ index, item, grandTotal, onUpdate, onDelete }: {
  index: number;
  item: BillingMilestone;
  grandTotal: number;
  onUpdate: (m: BillingMilestone) => void;
  onDelete: (id: string) => void;
}) {
  const [draft, setDraft] = useState({ ...item });
  const [editing, setEditing] = useState(false);

  function commit() {
    setEditing(false);
    onUpdate(draft);
  }

  const pct = draft.percentage ?? 0;
  const amount = draft.fixedAmount != null
    ? draft.fixedAmount
    : (pct / 100) * grandTotal;

  const colors = ["#F59E0B","#B45309","#138080","#A675FF","#10B981","#6366F1"];
  const dotColor = colors[(index - 1) % colors.length];

  if (editing) {
    return (
      <tr className="bg-amber-50/50">
        <td className="px-4 py-2 text-center text-xs text-gray-400">{index}</td>
        <td className="px-3 py-2">
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full border border-[#F59E0B]/60 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
        </td>
        <td className="px-3 py-2">
          <input value={draft.description ?? ""} placeholder="Condizione di pagamento…"
            onChange={(e) => setDraft({ ...draft, description: e.target.value || null })}
            className="w-full border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-1">
            <input type="number" min="0" max="100" step="0.1"
              value={draft.percentage ?? ""}
              placeholder="0"
              onChange={(e) => setDraft({ ...draft, percentage: e.target.value ? parseFloat(e.target.value) : null })}
              className="w-20 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
            <span className="text-gray-400 text-xs">%</span>
          </div>
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-1">
            <span className="text-gray-400 text-xs">€</span>
            <input type="number" min="0" step="100"
              value={draft.fixedAmount ?? ""}
              placeholder="auto"
              onChange={(e) => setDraft({ ...draft, fixedAmount: e.target.value ? parseFloat(e.target.value) : null })}
              className="w-28 border border-gray-200 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
          </div>
          <p className="text-[10px] text-gray-400 mt-0.5 pl-4">Lascia vuoto per calcolo automatico da %</p>
        </td>
        <td className="px-3 py-2">
          <input type="date" value={draft.dueDate ?? ""}
            onChange={(e) => setDraft({ ...draft, dueDate: e.target.value || null })}
            className="border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
        </td>
        <td className="px-3 py-2">
          <div className="flex gap-2">
            <button onClick={commit}
              className="text-xs font-medium px-2 py-1 rounded" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>
              Salva
            </button>
            <button onClick={() => { setDraft({ ...item }); setEditing(false); }}
              className="text-xs text-gray-400 hover:text-gray-600 px-1">Annulla</button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="hover:bg-gray-50 group">
      <td className="px-4 py-3 text-center">
        <span className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center mx-auto text-white" style={{ backgroundColor: dotColor }}>{index}</span>
      </td>
      <td className="px-4 py-3 font-medium text-gray-900">{item.name}</td>
      <td className="px-4 py-3 text-gray-500 text-sm max-w-xs truncate">{item.description ?? <span className="italic text-gray-300">—</span>}</td>
      <td className="px-4 py-3 text-gray-700 font-medium">{item.percentage != null ? `${item.percentage}%` : "—"}</td>
      <td className="px-4 py-3 font-semibold text-[#1E293B]">
        € {amount.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        {item.fixedAmount == null && item.percentage != null && <span className="text-[10px] text-gray-400 font-normal ml-1">(auto)</span>}
      </td>
      <td className="px-4 py-3 text-gray-500 text-sm">
        {item.dueDate ? new Date(item.dueDate + "T00:00:00").toLocaleDateString("it-IT") : <span className="italic text-gray-300">—</span>}
      </td>
      <td className="px-4 py-3 text-right opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={() => setEditing(true)} className="text-xs text-gray-400 hover:text-[#B45309] mr-3">Modifica</button>
        <button onClick={() => onDelete(item.id)} className="text-xs text-gray-400 hover:text-red-500">Elimina</button>
      </td>
    </tr>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [roleTypes, setRoleTypes] = useState<RoleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  // Column visibility — persisted per estimate in localStorage
  const [visibleRoleIds, setVisibleRoleIds] = useState<Set<string>>(new Set());
  const [columnsReady, setColumnsReady] = useState(false);

  // Expanded description rows
  const [expandedActivities, setExpandedActivities] = useState<Set<string>>(new Set());

  // Notes (post-mortem / tender outcome)
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);

  // Billing milestones
  const [billingMilestones, setBillingMilestones] = useState<BillingMilestone[]>([]);
  const [billingLoaded, setBillingLoaded] = useState(false);

  // Licensing add form
  const [addingLic, setAddingLic] = useState(false);
  const [newLic, setNewLic] = useState({ partner: "", product: "", isOptional: false, quantity: "1", unitPrice: "0", margin: "0" });

  // Effort table add forms
  const [addingActivityFor, setAddingActivityFor] = useState<string | null>(null);
  const [newActivityName, setNewActivityName] = useState("");
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [newMilestoneName, setNewMilestoneName] = useState("");

  const storageKey = `estimate-columns-${id}`;

  useEffect(() => {
    Promise.all([
      fetch(`/api/estimates/${id}`).then((r) => r.json()),
      fetch("/api/role-types").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
    ]).then(([est, roles, meData]: [Estimate, RoleType[], { id: string; role: string } | null]) => {
      setEstimate(est);
      setMe(meData);
      setNotes(est.notes ?? "");
      setShowNotes(!!(est.notes) || est.status === "won" || est.status === "lost");
      setRoleTypes(roles);
      // Restore saved column visibility, default to all visible
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const ids = JSON.parse(saved) as string[];
          // Filter to only include IDs still valid
          setVisibleRoleIds(new Set(ids.filter((i) => roles.some((r) => r.id === i))));
        } else {
          setVisibleRoleIds(new Set(roles.map((r) => r.id)));
        }
      } catch {
        setVisibleRoleIds(new Set(roles.map((r) => r.id)));
      }
      setColumnsReady(true);
      setLoading(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function handleColumnChange(ids: Set<string>) {
    setVisibleRoleIds(ids);
    localStorage.setItem(storageKey, JSON.stringify([...ids]));
  }

  // ── helpers ────────────────────────────────────────────────────────────────
  const visibleRoles = columnsReady ? roleTypes.filter((r) => visibleRoleIds.has(r.id)) : roleTypes;

  const getDays = useCallback(
    (activity: Activity, roleId: string) =>
      activity.allocations.find((al) => al.roleTypeId === roleId)?.days ?? 0,
    []
  );

  const activityCost = useCallback(
    (activity: Activity) => activity.allocations.reduce((s, al) => s + al.days * al.roleType.dailyRate, 0),
    []
  );

  const milestoneCost = useCallback(
    (milestone: Milestone) => milestone.activities.reduce((s, a) => s + activityCost(a), 0),
    [activityCost]
  );

  const milestoneDays = (milestone: Milestone) =>
    milestone.activities.flatMap((a) => a.allocations).reduce((s, al) => s + al.days, 0);

  if (loading || !estimate) return <p className="text-gray-500 p-6">Loading…</p>;

  const effortCost = estimate.milestones.reduce((s, m) => s + milestoneCost(m), 0);
  const licCost = estimate.licenses.reduce((s, l) => s + l.quantity * l.unitPrice * (1 + l.margin / 100), 0);
  const totalDays = estimate.milestones.flatMap((m) => m.activities).flatMap((a) => a.allocations).reduce((s, al) => s + al.days, 0);

  // ── state mutators ─────────────────────────────────────────────────────────

  async function updateStatus(status: string) {
    await fetch(`/api/estimates/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: estimate!.name, client: estimate!.client, description: estimate!.description, notes: estimate!.notes, status }),
    });
    setEstimate((p) => p && { ...p, status });
    if (status === "won" || status === "lost") setShowNotes(true);
  }

  async function saveName(name: string) {
    await fetch(`/api/estimates/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, client: estimate!.client, description: estimate!.description, notes: estimate!.notes, status: estimate!.status, startDate: estimate!.startDate }),
    });
    setEstimate((p) => p && { ...p, name });
  }

  function saveStartDate(startDate: string) {
    setEstimate((p) => p && { ...p, startDate });
    fetch(`/api/estimates/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: estimate!.name, client: estimate!.client, description: estimate!.description, notes: estimate!.notes, status: estimate!.status, startDate }),
    });
  }

  function saveNotes(value: string) {
    setEstimate((p) => p && { ...p, notes: value });
    fetch(`/api/estimates/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: estimate!.name, client: estimate!.client, description: estimate!.description, notes: value, status: estimate!.status, startDate: estimate!.startDate }),
    });
  }

  async function updateActivity(milestoneId: string, activity: Activity, patch: Partial<Pick<Activity, "name" | "description" | "isOptional">>) {
    const next = { name: activity.name, description: activity.description, isOptional: activity.isOptional, ...patch };
    await fetch(`/api/activities/${activity.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    setEstimate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        milestones: prev.milestones.map((m) =>
          m.id !== milestoneId ? m : {
            ...m, activities: m.activities.map((a) => a.id === activity.id ? { ...a, ...patch } : a),
          }
        ),
      };
    });
  }

  function upsertAllocation(milestoneId: string, activityId: string, roleTypeId: string, days: number) {
    // Optimistic update — apply immediately, persist in background
    setEstimate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        milestones: prev.milestones.map((m) =>
          m.id !== milestoneId ? m : {
            ...m,
            activities: m.activities.map((a) => {
              if (a.id !== activityId) return a;
              if (days <= 0) return { ...a, allocations: a.allocations.filter((al) => al.roleTypeId !== roleTypeId) };
              const exists = a.allocations.some((al) => al.roleTypeId === roleTypeId);
              const role = roleTypes.find((r) => r.id === roleTypeId)!;
              return {
                ...a,
                allocations: exists
                  ? a.allocations.map((al) => al.roleTypeId === roleTypeId ? { ...al, days } : al)
                  : [...a.allocations, { id: "pending", days, roleTypeId, roleType: role }],
              };
            }),
          }
        ),
      };
    });
    fetch(`/api/activities/${activityId}/allocations`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roleTypeId, days }),
    }).then((r) => r.json()).then((data) => {
      // Patch in the real ID once the server responds
      if (!data.deleted && data.id) {
        setEstimate((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            milestones: prev.milestones.map((m) =>
              m.id !== milestoneId ? m : {
                ...m,
                activities: m.activities.map((a) =>
                  a.id !== activityId ? a : {
                    ...a,
                    allocations: a.allocations.map((al) =>
                      al.roleTypeId === roleTypeId ? { ...al, id: data.id } : al
                    ),
                  }
                ),
              }
            ),
          };
        });
      }
    });
  }

  async function deleteActivity(milestoneId: string, activityId: string) {
    await fetch(`/api/activities/${activityId}`, { method: "DELETE" });
    setEstimate((prev) => prev && {
      ...prev,
      milestones: prev.milestones.map((m) =>
        m.id !== milestoneId ? m : { ...m, activities: m.activities.filter((a) => a.id !== activityId) }
      ),
    });
  }

  async function addActivity(milestoneId: string) {
    if (!newActivityName.trim()) return;
    const res = await fetch("/api/activities", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newActivityName, milestoneId }),
    });
    const a = await res.json();
    setEstimate((prev) => prev && {
      ...prev,
      milestones: prev.milestones.map((m) => m.id === milestoneId ? { ...m, activities: [...m.activities, a] } : m),
    });
    setNewActivityName("");
    setAddingActivityFor(null);
  }

  async function deleteMilestone(milestoneId: string) {
    if (!confirm("Delete this milestone and all its activities?")) return;
    await fetch(`/api/milestones/${milestoneId}`, { method: "DELETE" });
    setEstimate((prev) => prev && { ...prev, milestones: prev.milestones.filter((m) => m.id !== milestoneId) });
  }

  async function renameMilestone(milestoneId: string, name: string) {
    await fetch(`/api/milestones/${milestoneId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setEstimate((prev) => prev && {
      ...prev,
      milestones: prev.milestones.map((m) => m.id === milestoneId ? { ...m, name } : m),
    });
  }

  async function moveMilestone(milestoneId: string, direction: "up" | "down") {
    const sorted = [...estimate!.milestones].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((m) => m.id === milestoneId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const updated = sorted.map((m, i) => {
      if (i === idx) return { ...m, order: sorted[swapIdx].order };
      if (i === swapIdx) return { ...m, order: sorted[idx].order };
      return m;
    });
    setEstimate((prev) => prev && { ...prev, milestones: updated });
    await fetch(`/api/estimates/${id}/milestone-order`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated.map((m) => ({ id: m.id, order: m.order }))),
    });
  }

  async function addMilestone() {
    if (!newMilestoneName.trim()) return;
    const res = await fetch("/api/milestones", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newMilestoneName, estimateId: id }),
    });
    const m = await res.json();
    setEstimate((prev) => prev && { ...prev, milestones: [...prev.milestones, m] });
    setNewMilestoneName("");
    setAddingMilestone(false);
  }

  async function addLicense() {
    const res = await fetch("/api/licenses", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner: newLic.partner, product: newLic.product,
        isOptional: newLic.isOptional,
        quantity: parseInt(newLic.quantity), unitPrice: parseFloat(newLic.unitPrice),
        margin: parseFloat(newLic.margin), estimateId: id,
      }),
    });
    const item = await res.json();
    setEstimate((prev) => prev && { ...prev, licenses: [...prev.licenses, item] });
    setNewLic({ partner: "", product: "", isOptional: false, quantity: "1", unitPrice: "0", margin: "0" });
    setAddingLic(false);
  }

  async function deleteLicense(licId: string) {
    await fetch(`/api/licenses/${licId}`, { method: "DELETE" });
    setEstimate((prev) => prev && { ...prev, licenses: prev.licenses.filter((l) => l.id !== licId) });
  }

  function toggleLicenseOptional(lic: LicenseItem) {
    const updated = { ...lic, isOptional: !lic.isOptional };
    setEstimate((prev) => prev && { ...prev, licenses: prev.licenses.map((l) => l.id === lic.id ? updated : l) });
    fetch(`/api/licenses/${lic.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
  }

  async function saveAsTemplate() {
    if (!templateName.trim()) return;
    await fetch("/api/templates", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: templateName, estimateId: id }),
    });
    setSavingTemplate(false);
    setTemplateName("");
    alert("Template saved!");
  }

  function saveGanttOverride(activityId: string, ganttOffset: number, ganttDuration: number) {
    setEstimate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        milestones: prev.milestones.map((m) => ({
          ...m,
          activities: m.activities.map((a) =>
            a.id === activityId ? { ...a, ganttOffset, ganttDuration } : a
          ),
        })),
      };
    });
    fetch(`/api/activities/${activityId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ganttOffset, ganttDuration }),
    });
  }

  function resetGanttOverride(activityId: string) {
    setEstimate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        milestones: prev.milestones.map((m) => ({
          ...m,
          activities: m.activities.map((a) =>
            a.id === activityId ? { ...a, ganttOffset: null, ganttDuration: null } : a
          ),
        })),
      };
    });
    fetch(`/api/activities/${activityId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ganttOffset: null, ganttDuration: null }),
    });
  }

  // ── Billing milestone functions ───────────────────────────────────────────
  async function loadBilling() {
    if (billingLoaded) return;
    const data = await fetch(`/api/estimates/${id}/billing-milestones`).then((r) => r.json());
    setBillingMilestones(data);
    setBillingLoaded(true);
  }

  async function addBillingMilestone() {
    const res = await fetch(`/api/estimates/${id}/billing-milestones`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Milestone", percentage: null }),
    });
    const item = await res.json();
    setBillingMilestones((prev) => [...prev, item]);
  }

  function updateBillingMilestone(updatedItem: BillingMilestone) {
    setBillingMilestones((prev) => prev.map((b) => (b.id === updatedItem.id ? updatedItem : b)));
    fetch(`/api/billing-milestones/${updatedItem.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatedItem),
    });
  }

  async function deleteBillingMilestone(milestoneId: string) {
    setBillingMilestones((prev) => prev.filter((b) => b.id !== milestoneId));
    fetch(`/api/billing-milestones/${milestoneId}`, { method: "DELETE" });
  }

  function toggleExpand(activityId: string) {
    setExpandedActivities((prev) => {
      const next = new Set(prev);
      if (next.has(activityId)) next.delete(activityId);
      else next.add(activityId);
      return next;
    });
  }

  const sortedMilestones = [...estimate.milestones].sort((a, b) => a.order - b.order);
  // +4: activity name, days, cost, type, delete
  const totalCols = 1 + visibleRoles.length + 4;

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <button onClick={() => router.push("/")} className="text-sm text-gray-400 hover:text-gray-600 mb-1 block">← Estimates</button>
          <h1 className="text-2xl font-bold">
            <EditableCell value={estimate.name} onSave={saveName} className="text-2xl font-bold" />
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">{estimate.client}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
          <select value={estimate.status} onChange={(e) => updateStatus(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] bg-white">
            {STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
          <button onClick={() => setShowShare(true)} className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50 bg-white">
            Share
          </button>
          <button onClick={() => setSavingTemplate(true)} className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50 bg-white">
            Save as Template
          </button>
          <button onClick={() => setShowExport(true)} className="text-sm rounded-lg px-3 py-1.5 font-semibold" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>
            Export Excel
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total days", value: `${totalDays}d` },
          { label: "Effort cost", value: fmt(effortCost) },
          { label: "Licensing", value: fmt(licCost) },
          { label: "Grand total", value: fmt(effortCost + licCost), highlight: true },
        ].map((c) => (
          <div key={c.label} className={`border rounded-xl p-4 ${c.highlight ? "bg-amber-50 border-[#F59E0B]/30" : "bg-white border-gray-200"}`}>
            <p className="text-xs text-gray-500 mb-1">{c.label}</p>
            <p className={`text-xl font-bold ${c.highlight ? "text-[#1E293B]" : "text-gray-900"}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* Notes / tender outcome */}
      {showNotes ? (
        <div className={`mb-5 rounded-xl border p-4 ${
          estimate.status === "won"  ? "bg-green-50 border-green-200" :
          estimate.status === "lost" ? "bg-red-50 border-red-100" :
          "bg-gray-50 border-gray-200"
        }`}>
          <div className="flex items-center justify-between mb-2">
            <p className={`text-xs font-semibold uppercase tracking-wide ${
              estimate.status === "won" ? "text-green-700" :
              estimate.status === "lost" ? "text-red-600" :
              "text-gray-500"
            }`}>
              {estimate.status === "won" ? "Why we won" :
               estimate.status === "lost" ? "Why we lost" :
               "Notes"}
            </p>
            {!notes && <button onClick={() => setShowNotes(false)} className="text-gray-300 hover:text-gray-500 text-xs">✕</button>}
          </div>
          <textarea
            autoFocus={!notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={(e) => { if (e.target.value !== (estimate.notes ?? "")) saveNotes(e.target.value); }}
            placeholder={
              estimate.status === "won"  ? "What made the difference? Client feedback, competitive advantages…" :
              estimate.status === "lost" ? "What went wrong? Price, timing, competitor, requirements mismatch…" :
              "Add notes about this tender…"
            }
            rows={3}
            className="w-full text-sm text-gray-700 border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#F59E0B] resize-none bg-white placeholder-gray-300"
          />
        </div>
      ) : (
        <button onClick={() => setShowNotes(true)} className="mb-5 text-sm text-gray-400 hover:text-[#B45309] flex items-center gap-1">
          + Add notes
        </button>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-5 bg-gray-100 rounded-lg p-1 w-fit">
        {TAB_KEYS.map((tab) => (
          <button key={tab}
            onClick={() => { setActiveTab(tab); if (tab === "billing") loadBilling(); }}
            className={`px-4 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${activeTab === tab ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"}`}>
            {tab === "billing" ? "Fatturazione" : tab}
          </button>
        ))}
      </div>

      {/* Modals */}
      {showExport && <ExportModal estimateId={id} onClose={() => setShowExport(false)} />}
      {showShare && (
        <ShareDialog estimateId={id} owner={estimate.owner ?? null} onClose={() => setShowShare(false)} />
      )}
      {savingTemplate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-sm shadow-xl">
            <h2 className="text-lg font-semibold mb-3">Save as Template</h2>
            <input autoFocus placeholder="Template name" value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && saveAsTemplate()}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
            <div className="flex gap-3">
              <button onClick={saveAsTemplate} className="flex-1 py-2 rounded-lg text-sm font-semibold" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>Save</button>
              <button onClick={() => setSavingTemplate(false)} className="flex-1 border border-gray-300 py-2 rounded-lg text-sm hover:bg-gray-50">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ EFFORT TAB ═══════════════════════════════════════════════════════ */}
      {activeTab === "effort" && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {roleTypes.length === 0 ? (
            <div className="p-8 text-center text-gray-400">
              <p>No roles defined yet.</p>
              <a href="/role-types" className="text-[#B45309] hover:underline text-sm mt-1 block">Set up roles & rates →</a>
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100 bg-gray-50/60">
                <p className="text-xs text-gray-400">Click any cell to edit · Click activity name ▸ to expand description</p>
                <ColumnPicker
                roleTypes={roleTypes}
                visibleIds={visibleRoleIds}
                onChange={handleColumnChange}
                onRoleCreated={(role) => setRoleTypes((prev) => [...prev, role])}
              />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      {/* expand toggle + name */}
                      <th className="text-left px-4 py-3 font-semibold text-gray-700 min-w-[240px]">Activity</th>
                      {visibleRoles.map((r) => (
                        <th key={r.id} className="text-center px-2 py-3 font-semibold text-gray-700 min-w-[70px]">
                          <span className="block text-xs font-semibold">{r.name.split(" ").map((w) => w[0]).join("")}</span>
                          <span className="block text-[10px] font-normal text-gray-400 whitespace-nowrap">{r.name}</span>
                        </th>
                      ))}
                      <th className="text-right px-3 py-3 font-semibold text-gray-700 min-w-[56px]">Days</th>
                      <th className="text-right px-3 py-3 font-semibold text-gray-700 min-w-[88px]">Cost</th>
                      <th className="px-3 py-3 min-w-[88px]">Type</th>
                      <th className="px-2 py-3 w-6" />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedMilestones.map((milestone, mIdx) => {
                      const mDays = milestoneDays(milestone);
                      const mCost = milestoneCost(milestone);
                      const isFirst = mIdx === 0;
                      const isLast = mIdx === sortedMilestones.length - 1;

                      return [
                        // Milestone header
                        <tr key={`m-${milestone.id}`} className="bg-amber-50 border-y border-[#F59E0B]/20">
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <div className="flex flex-col gap-0.5">
                                <button onClick={() => moveMilestone(milestone.id, "up")} disabled={isFirst}
                                  className="text-gray-400 hover:text-[#B45309] disabled:opacity-20 text-[10px] leading-none px-0.5" title="Move up">▲</button>
                                <button onClick={() => moveMilestone(milestone.id, "down")} disabled={isLast}
                                  className="text-gray-400 hover:text-[#B45309] disabled:opacity-20 text-[10px] leading-none px-0.5" title="Move down">▼</button>
                              </div>
                              <EditableCell value={milestone.name} onSave={(name) => renameMilestone(milestone.id, name)}
                                className="font-semibold text-[#1E293B] text-sm" />
                            </div>
                          </td>
                          {visibleRoles.map((r) => (
                            <td key={r.id} className="px-2 py-2 text-center text-xs text-[#B45309]/70">
                              {milestone.activities.flatMap((a) => a.allocations).filter((al) => al.roleTypeId === r.id).reduce((s, al) => s + al.days, 0) || ""}
                            </td>
                          ))}
                          <td className="px-3 py-2 text-right text-xs font-semibold text-[#1E293B]">{mDays > 0 ? mDays : ""}</td>
                          <td className="px-3 py-2 text-right text-xs font-semibold text-[#1E293B]">{mCost > 0 ? fmt(mCost) : ""}</td>
                          <td className="px-3 py-2">
                            <button onClick={() => { setAddingActivityFor(milestone.id); setNewActivityName(""); }}
                              className="text-xs text-[#B45309] hover:text-[#1E293B] font-medium whitespace-nowrap">+ Activity</button>
                          </td>
                          <td className="px-2 py-2">
                            <button onClick={() => deleteMilestone(milestone.id)} className="text-gray-300 hover:text-red-400 text-xs">✕</button>
                          </td>
                        </tr>,

                        // Activity rows
                        ...milestone.activities.flatMap((activity) => {
                          const aDays = activity.allocations.reduce((s, al) => s + al.days, 0);
                          const aCost = activityCost(activity);
                          const isExpanded = expandedActivities.has(activity.id);

                          return [
                            <tr key={activity.id}
                              className={`border-b border-gray-50 hover:bg-gray-50/70 transition-colors ${activity.isOptional ? "opacity-80" : ""}`}>
                              <td className="px-4 py-2">
                                <div className="flex items-center gap-1.5 pl-6">
                                  {/* expand toggle */}
                                  <button
                                    onClick={() => toggleExpand(activity.id)}
                                    className={`text-gray-300 hover:text-indigo-500 transition-colors text-xs leading-none flex-shrink-0 ${isExpanded ? "text-[#B45309]/70" : ""}`}
                                    title={isExpanded ? "Hide description" : "Show / edit description"}
                                  >
                                    {isExpanded ? "▾" : "▸"}
                                  </button>
                                  <EditableCell value={activity.name}
                                    onSave={(name) => updateActivity(milestone.id, activity, { name })}
                                    placeholder="Activity name" className="text-sm text-gray-800" />
                                  {activity.description && !isExpanded && (
                                    <span className="text-[10px] text-gray-400 truncate max-w-[120px]" title={activity.description}>
                                      {activity.description}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {visibleRoles.map((r) => (
                                <td key={r.id} className="px-2 py-1.5 text-center">
                                  <DayCell days={getDays(activity, r.id)}
                                    onSave={(d) => upsertAllocation(milestone.id, activity.id, r.id, d)} />
                                </td>
                              ))}
                              <td className="px-3 py-2 text-right text-sm font-medium text-gray-700">{aDays > 0 ? aDays : ""}</td>
                              <td className="px-3 py-2 text-right text-sm text-gray-700">{aCost > 0 ? fmt(aCost) : ""}</td>
                              <td className="px-3 py-2">
                                <button onClick={() => updateActivity(milestone.id, activity, { isOptional: !activity.isOptional })}
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full border transition-colors ${activity.isOptional ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border-green-300 bg-green-50 text-green-700 hover:bg-green-100"}`}
                                  title="Toggle required / optional">
                                  {activity.isOptional ? "Optional" : "Required"}
                                </button>
                              </td>
                              <td className="px-2 py-2">
                                <button onClick={() => deleteActivity(milestone.id, activity.id)} className="text-gray-200 hover:text-red-400 text-xs">✕</button>
                              </td>
                            </tr>,

                            // Description row (conditionally rendered)
                            isExpanded && (
                              <DescriptionRow
                                key={`desc-${activity.id}`}
                                colSpan={totalCols}
                                activity={activity}
                                onSave={(description) => updateActivity(milestone.id, activity, { description })}
                              />
                            ),
                          ].filter(Boolean);
                        }),

                        // Inline add-activity row
                        addingActivityFor === milestone.id && (
                          <tr key={`add-${milestone.id}`} className="bg-amber-50/40 border-b border-[#F59E0B]/20">
                            <td className="px-4 py-2 pl-12" colSpan={totalCols}>
                              <div className="flex gap-2 items-center">
                                <input autoFocus placeholder="New activity name…" value={newActivityName}
                                  onChange={(e) => setNewActivityName(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === "Enter") addActivity(milestone.id); if (e.key === "Escape") setAddingActivityFor(null); }}
                                  className="flex-1 max-w-xs border border-[#F59E0B]/50 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
                                <button onClick={() => addActivity(milestone.id)} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>Add</button>
                                <button onClick={() => setAddingActivityFor(null)} className="text-gray-400 hover:text-gray-600 text-sm px-1">✕</button>
                              </div>
                            </td>
                          </tr>
                        ),
                      ].filter(Boolean);
                    })}

                    {/* Grand total row */}
                    <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                      <td className="px-4 py-3 text-gray-700">Total</td>
                      {visibleRoles.map((r) => {
                        const roleDays = estimate.milestones.flatMap((m) => m.activities).flatMap((a) => a.allocations)
                          .filter((al) => al.roleTypeId === r.id).reduce((s, al) => s + al.days, 0);
                        return <td key={r.id} className="px-2 py-3 text-center text-gray-600 text-sm">{roleDays > 0 ? roleDays : ""}</td>;
                      })}
                      <td className="px-3 py-3 text-right text-gray-700">{totalDays}</td>
                      <td className="px-3 py-3 text-right text-[#1E293B]">{fmt(effortCost)}</td>
                      <td colSpan={2} />
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Add milestone bar */}
          <div className="border-t border-gray-100 p-3">
            {addingMilestone ? (
              <div className="flex gap-2">
                <input autoFocus placeholder="Milestone name…" value={newMilestoneName}
                  onChange={(e) => setNewMilestoneName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") addMilestone(); if (e.key === "Escape") setAddingMilestone(false); }}
                  className="flex-1 max-w-xs border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
                <button onClick={addMilestone} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>Add</button>
                <button onClick={() => setAddingMilestone(false)} className="text-gray-400 hover:text-gray-600 text-sm px-1">✕</button>
              </div>
            ) : (
              <button onClick={() => setAddingMilestone(true)} className="text-sm text-[#B45309] hover:text-[#1E293B] font-medium">+ Add Milestone</button>
            )}
          </div>
        </div>
      )}

      {/* ══ LICENSING TAB ════════════════════════════════════════════════════ */}
      {activeTab === "licensing" && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {["Partner", "Product", "Qty", "Unit Price", "Margin", "Total"].map((h, i) => (
                  <th key={h} className={`px-4 py-3 font-semibold text-gray-700 ${i > 1 ? "text-right" : "text-left"}`}>{h}</th>
                ))}
                <th className="px-4 py-3 text-center font-semibold text-gray-700 w-24">Type</th>
                <th className="px-4 py-3 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {estimate.licenses.map((lic) => (
                <tr key={lic.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">{lic.partner}</td>
                  <td className="px-4 py-3">{lic.product}</td>
                  <td className="px-4 py-3 text-right">{lic.quantity}</td>
                  <td className="px-4 py-3 text-right">{fmt(lic.unitPrice)}</td>
                  <td className="px-4 py-3 text-right">{lic.margin}%</td>
                  <td className="px-4 py-3 text-right font-medium">{fmt(lic.quantity * lic.unitPrice * (1 + lic.margin / 100))}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => toggleLicenseOptional(lic)}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-colors ${lic.isOptional ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border-green-300 bg-green-50 text-green-700 hover:bg-green-100"}`}>
                      {lic.isOptional ? "Optional" : "Required"}
                    </button>
                  </td>
                  <td className="px-4 py-3"><button onClick={() => deleteLicense(lic.id)} className="text-gray-300 hover:text-red-400">✕</button></td>
                </tr>
              ))}
              {estimate.licenses.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400 italic">No licensing items yet.</td></tr>
              )}
            </tbody>
            {estimate.licenses.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t border-gray-200 font-semibold">
                  <td colSpan={5} className="px-4 py-3 text-right">Total</td>
                  <td className="px-4 py-3 text-right">{fmt(licCost)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
          {addingLic ? (
            <div className="border-t border-gray-200 p-4">
              <div className="grid grid-cols-5 gap-3 mb-3">
                {(["partner", "product"] as const).map((f) => (
                  <input key={f} placeholder={f.charAt(0).toUpperCase() + f.slice(1)} value={newLic[f]}
                    onChange={(e) => setNewLic({ ...newLic, [f]: e.target.value })}
                    className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
                ))}
                <input type="number" placeholder="Qty" value={newLic.quantity} onChange={(e) => setNewLic({ ...newLic, quantity: e.target.value })}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
                <input type="number" placeholder="Unit price €" value={newLic.unitPrice} onChange={(e) => setNewLic({ ...newLic, unitPrice: e.target.value })}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
                <input type="number" placeholder="Margin %" value={newLic.margin} onChange={(e) => setNewLic({ ...newLic, margin: e.target.value })}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
              </div>
              <div className="flex items-center gap-4">
                <button onClick={addLicense} className="px-4 py-1.5 rounded-lg text-sm font-semibold" style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}>Add</button>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600 select-none">
                  <input type="checkbox" checked={newLic.isOptional} onChange={(e) => setNewLic({ ...newLic, isOptional: e.target.checked })}
                    className="w-4 h-4 accent-[#F59E0B]" />
                  Optional
                </label>
                <button onClick={() => setAddingLic(false)} className="text-gray-400 hover:text-gray-600 text-sm ml-2">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="border-t border-gray-100 p-3">
              <button onClick={() => setAddingLic(true)} className="text-sm text-[#B45309] hover:text-[#1E293B] font-medium">+ Add licensing item</button>
            </div>
          )}
        </div>
      )}

      {/* ══ SUMMARY TAB ══════════════════════════════════════════════════════ */}
      {activeTab === "summary" && (
        <div className="space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-4 py-3 font-semibold text-gray-700">Milestone</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-700">Days</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-700">Required</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-700">Optional</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-700">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sortedMilestones.map((m) => {
                  const mDays = milestoneDays(m);
                  const mReq = m.activities.filter((a) => !a.isOptional).reduce((s, a) => s + activityCost(a), 0);
                  const mOpt = m.activities.filter((a) => a.isOptional).reduce((s, a) => s + activityCost(a), 0);
                  return (
                    <tr key={m.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium">{m.name}</td>
                      <td className="px-4 py-3 text-right text-gray-500">{mDays}</td>
                      <td className="px-4 py-3 text-right text-green-700">{mReq > 0 ? fmt(mReq) : "—"}</td>
                      <td className="px-4 py-3 text-right text-amber-700">{mOpt > 0 ? fmt(mOpt) : "—"}</td>
                      <td className="px-4 py-3 text-right">{fmt(mReq + mOpt)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const reqTotal = estimate.milestones.flatMap((m) => m.activities).filter((a) => !a.isOptional).reduce((s, a) => s + activityCost(a), 0);
                  const optTotal = estimate.milestones.flatMap((m) => m.activities).filter((a) => a.isOptional).reduce((s, a) => s + activityCost(a), 0);
                  return (
                    <>
                      <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
                        <td className="px-4 py-3">Effort subtotal</td>
                        <td className="px-4 py-3 text-right text-gray-600">{totalDays}</td>
                        <td className="px-4 py-3 text-right text-green-700">{fmt(reqTotal)}</td>
                        <td className="px-4 py-3 text-right text-amber-700">{fmt(optTotal)}</td>
                        <td className="px-4 py-3 text-right">{fmt(effortCost)}</td>
                      </tr>
                      <tr className="border-t border-gray-100">
                        <td className="px-4 py-3 text-gray-600" colSpan={4}>Licensing subtotal</td>
                        <td className="px-4 py-3 text-right">{fmt(licCost)}</td>
                      </tr>
                      <tr className="border-t-2 border-gray-300 font-bold text-base">
                        <td className="px-4 py-3" colSpan={2}>Grand Total</td>
                        <td className="px-4 py-3 text-right text-green-700 text-sm font-semibold">Req: {fmt(reqTotal + licCost)}</td>
                        <td className="px-4 py-3 text-right text-amber-700 text-sm font-semibold">+Opt: {fmt(optTotal)}</td>
                        <td className="px-4 py-3 text-right text-[#1E293B]">{fmt(effortCost + licCost)}</td>
                      </tr>
                    </>
                  );
                })()}
              </tfoot>
            </table>
          </div>

          {roleTypes.length > 0 && (
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">Role</th>
                    <th className="text-right px-4 py-3 font-semibold text-gray-700">Total Days</th>
                    <th className="text-right px-4 py-3 font-semibold text-gray-700">Day Rate</th>
                    <th className="text-right px-4 py-3 font-semibold text-gray-700">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {roleTypes.map((r) => {
                    const rDays = estimate.milestones.flatMap((m) => m.activities).flatMap((a) => a.allocations)
                      .filter((al) => al.roleTypeId === r.id).reduce((s, al) => s + al.days, 0);
                    if (rDays === 0) return null;
                    return (
                      <tr key={r.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium">{r.name}</td>
                        <td className="px-4 py-3 text-right">{rDays}</td>
                        <td className="px-4 py-3 text-right text-gray-500">€{r.dailyRate.toLocaleString("it-IT")}</td>
                        <td className="px-4 py-3 text-right font-medium">{fmt(rDays * r.dailyRate)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ BILLING TAB ══════════════════════════════════════════════════════ */}
      {activeTab === "billing" && (
        <BillingTab
          milestones={billingMilestones}
          grandTotal={
            estimate.milestones.flatMap((m) => m.activities).flatMap((a) => a.allocations)
              .reduce((s, al) => s + al.days * al.roleType.dailyRate, 0) +
            estimate.licenses.reduce((s, l) => s + l.quantity * l.unitPrice * (1 + l.margin / 100), 0)
          }
          onAdd={addBillingMilestone}
          onUpdate={updateBillingMilestone}
          onDelete={deleteBillingMilestone}
        />
      )}

      {/* ══ GANTT TAB ════════════════════════════════════════════════════════ */}
      {activeTab === "gantt" && (
        <GanttChart
          milestones={estimate.milestones as GanttMilestone[]}
          startDateStr={estimate.startDate ?? new Date().toISOString().slice(0, 10)}
          estimateName={estimate.name}
          onStartDateChange={saveStartDate}
          onSaveGantt={saveGanttOverride}
          onResetGantt={resetGanttOverride}
          onRenameActivity={(actId, name) => {
            setEstimate((prev) => prev && {
              ...prev,
              milestones: prev.milestones.map((m) => ({
                ...m,
                activities: m.activities.map((a) => a.id === actId ? { ...a, name } : a),
              })),
            });
            fetch(`/api/activities/${actId}`, {
              method: "PUT", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name }),
            });
          }}
          onRenameMilestone={(msId, name) => renameMilestone(msId, name)}
          onToggleOptional={(actId) => {
            const act = estimate.milestones.flatMap((m) => m.activities).find((a) => a.id === actId);
            if (act) updateActivity(
              estimate.milestones.find((m) => m.activities.some((a) => a.id === actId))!.id,
              act,
              { isOptional: !act.isOptional },
            );
          }}
        />
      )}

      {activeTab === "comments" && (
        <CommentsPanel
          estimateId={id}
          ownerId={estimate.owner?.id ?? null}
          collaborators={[
            ...(estimate.owner ? [estimate.owner] : []),
            ...(estimate.members ?? []).map((m) => m.user),
          ]}
        />
      )}

      {activeTab === "history" && (
        <HistoryPanel
          estimateId={id}
          canEdit={
            !!me &&
            (me.role === "admin" ||
              !estimate.owner ||
              estimate.owner.id === me.id ||
              (estimate.members ?? []).some((m) => m.user.id === me.id && m.role === "editor"))
          }
        />
      )}
    </div>
  );
}
