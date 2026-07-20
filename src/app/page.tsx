"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Estimate = {
  id: string;
  name: string;
  client: string;
  status: string;
  updatedAt: string;
  milestones: { activities: { allocations: { days: number; roleType: { dailyRate: number } }[] }[] }[];
  licenses: { quantity: number; unitPrice: number; margin: number }[];
  owner?: { id: string; name: string } | null;
  members?: { role: string; user: { id: string; name: string } }[];
};

type Me = { id: string; role: string };

function calcTotal(estimate: Estimate) {
  const effort = estimate.milestones
    .flatMap((m) => m.activities)
    .flatMap((a) => a.allocations)
    .reduce((s, al) => s + al.days * al.roleType.dailyRate, 0);
  const lic = estimate.licenses.reduce(
    (s, l) => s + l.quantity * l.unitPrice * (1 + l.margin / 100),
    0
  );
  return effort + lic;
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600",
  sent:  "bg-blue-100 text-blue-700",
  won:   "bg-green-100 text-green-700",
  lost:  "bg-red-100 text-red-600",
};

export default function HomePage() {
  const router = useRouter();
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: "", client: "", description: "" });
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/estimates").then((r) => r.json()),
      fetch("/api/templates").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
    ]).then(([est, tpl, meData]) => {
      setEstimates(est);
      setTemplates(tpl);
      setMe(meData);
      setLoading(false);
    });
  }, []);

  async function createEstimate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/estimates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, templateId: templateId || undefined }),
    });
    const est = await res.json();
    router.push(`/estimates/${est.id}`);
  }

  async function deleteEstimate(id: string) {
    if (!confirm("Delete this estimate?")) return;
    await fetch(`/api/estimates/${id}`, { method: "DELETE" });
    setEstimates((prev) => prev.filter((e) => e.id !== id));
  }

  if (loading) return <p className="text-gray-500">Loading…</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Estimates</h1>
        <button
          onClick={() => setShowNew(true)}
          className="px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
        >
          + New Estimate
        </button>
      </div>

      {showNew && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-semibold mb-4">New Estimate</h2>
            <form onSubmit={createEstimate} className="space-y-3">
              <input
                required
                placeholder="Estimate name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <input
                required
                placeholder="Client name"
                value={form.client}
                onChange={(e) => setForm({ ...form, client: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <textarea
                placeholder="Description (optional)"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                rows={2}
              />
              {templates.length > 0 && (
                <select
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                >
                  <option value="">Start from scratch (default milestones)</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-lg text-sm font-semibold transition-colors"
                  style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => setShowNew(false)}
                  className="flex-1 border border-gray-300 py-2 rounded-lg text-sm hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {estimates.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg">No estimates yet.</p>
          <p className="text-sm mt-1">Create your first one to get started.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {estimates.map((est) => (
            <div
              key={est.id}
              className="bg-white border border-gray-200 rounded-xl p-5 flex items-center gap-4 hover:shadow-sm transition-shadow"
            >
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <Link
                    href={`/estimates/${est.id}`}
                    className="font-semibold text-gray-900 hover:text-[#1E293B]"
                  >
                    {est.name}
                  </Link>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[est.status] ?? "bg-gray-100"}`}
                  >
                    {est.status}
                  </span>
                  {me && est.owner && est.owner.id !== me.id && (
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-100 text-purple-700">
                      shared by {est.owner.name}
                    </span>
                  )}
                  {me && est.owner?.id === me.id && (est.members?.length ?? 0) > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-50 text-purple-500">
                      shared with {est.members!.length}
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-500">{est.client}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-gray-900">
                  €{calcTotal(est).toLocaleString("it-IT", { maximumFractionDigits: 0 })}
                </p>
                <p className="text-xs text-gray-400">
                  {new Date(est.updatedAt).toLocaleDateString("it-IT")}
                </p>
              </div>
              {me && (me.role === "admin" || !est.owner || est.owner.id === me.id) && (
                <button
                  onClick={() => deleteEstimate(est.id)}
                  className="text-gray-400 hover:text-red-500 text-sm px-2"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
