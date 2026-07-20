"use client";

import { useEffect, useState } from "react";

type RoleType = { id: string; name: string; dailyRate: number };

const BTN = { backgroundColor: "#F59E0B", color: "#1E293B" };

export default function RoleTypesPage() {
  const [roles, setRoles] = useState<RoleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: "", dailyRate: "" });
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", dailyRate: "" });

  useEffect(() => {
    fetch("/api/role-types")
      .then((r) => r.json())
      .then((data) => { setRoles(data); setLoading(false); });
  }, []);

  async function addRole(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/role-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.name, dailyRate: parseFloat(form.dailyRate) }),
    });
    const role = await res.json();
    setRoles((prev) => [...prev, role]);
    setForm({ name: "", dailyRate: "" });
    setAdding(false);
  }

  async function saveEdit(id: string) {
    const res = await fetch(`/api/role-types/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editForm.name, dailyRate: parseFloat(editForm.dailyRate) }),
    });
    const updated = await res.json();
    setRoles((prev) => prev.map((r) => (r.id === id ? updated : r)));
    setEditingId(null);
  }

  async function deleteRole(id: string) {
    if (!confirm("Delete this role?")) return;
    await fetch(`/api/role-types/${id}`, { method: "DELETE" });
    setRoles((prev) => prev.filter((r) => r.id !== id));
  }

  if (loading) return <p className="text-gray-500">Loading…</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Roles & Day Rates</h1>
        <button onClick={() => setAdding(true)}
          className="px-4 py-2 rounded-lg text-sm font-semibold"
          style={BTN}>
          + Add Role
        </button>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-semibold text-gray-700">Role</th>
              <th className="text-right px-4 py-3 font-semibold text-gray-700">Day Rate (€)</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {roles.map((role) => (
              <tr key={role.id} className="hover:bg-gray-50">
                {editingId === role.id ? (
                  <>
                    <td className="px-4 py-2">
                      <input value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-full focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
                    </td>
                    <td className="px-4 py-2">
                      <input type="number" value={editForm.dailyRate}
                        onChange={(e) => setEditForm({ ...editForm, dailyRate: e.target.value })}
                        className="border border-gray-300 rounded px-2 py-1 text-sm w-24 text-right focus:outline-none focus:ring-1 focus:ring-[#F59E0B]" />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => saveEdit(role.id)}
                        className="text-[#B45309] hover:text-[#1E293B] text-xs mr-3 font-medium">Save</button>
                      <button onClick={() => setEditingId(null)}
                        className="text-gray-400 hover:text-gray-600 text-xs">Cancel</button>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3 font-medium">{role.name}</td>
                    <td className="px-4 py-3 text-right">€{role.dailyRate.toLocaleString("it-IT")}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => { setEditingId(role.id); setEditForm({ name: role.name, dailyRate: String(role.dailyRate) }); }}
                        className="text-gray-400 hover:text-[#B45309] text-xs mr-3">
                        Edit
                      </button>
                      <button onClick={() => deleteRole(role.id)}
                        className="text-gray-400 hover:text-red-500 text-xs">Delete</button>
                    </td>
                  </>
                )}
              </tr>
            ))}
            {roles.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-gray-400 italic">No roles yet. Add your first one.</td></tr>
            )}
          </tbody>
        </table>

        {adding && (
          <form onSubmit={addRole} className="border-t border-gray-200 p-4 flex gap-3 items-end">
            <div className="flex-1">
              <label className="block text-xs text-gray-500 mb-1">Role name</label>
              <input autoFocus required placeholder="e.g. Senior Consultant"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Day rate (€)</label>
              <input required type="number" min="0" placeholder="800"
                value={form.dailyRate} onChange={(e) => setForm({ ...form, dailyRate: e.target.value })}
                className="w-28 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold" style={BTN}>Add</button>
            <button type="button" onClick={() => setAdding(false)}
              className="text-gray-400 hover:text-gray-600 text-sm px-2">Cancel</button>
          </form>
        )}
      </div>

      <p className="mt-4 text-xs text-gray-400">
        Day rates are used to calculate effort cost. You can update them at any time — existing estimates will reflect the new rates.
      </p>
    </div>
  );
}
