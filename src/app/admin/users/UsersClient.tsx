"use client";

import { useEffect, useState } from "react";

type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  _count?: { ownedEstimates: number };
};

const emptyForm = { email: "", name: "", password: "", role: "user" };

export default function UsersClient({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((data) => {
        setUsers(data);
        setLoading(false);
      });
  }, []);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error ?? "Failed to create user");
      return;
    }
    setUsers((prev) => [...prev, body].sort((a, b) => a.name.localeCompare(b.name)));
    setForm(emptyForm);
    setShowNew(false);
  }

  async function patchUser(id: string, patch: Record<string, unknown>) {
    const res = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const body = await res.json();
    if (!res.ok) {
      alert(body.error ?? "Update failed");
      return false;
    }
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...body } : u)));
    return true;
  }

  async function deleteUser(u: User) {
    if (!confirm(`Delete ${u.name}? Their estimates will be transferred to you.`)) return;
    const res = await fetch(`/api/users/${u.id}`, { method: "DELETE" });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      alert(body?.error ?? "Delete failed");
      return;
    }
    setUsers((prev) => prev.filter((x) => x.id !== u.id));
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetFor) return;
    const ok = await patchUser(resetFor.id, { password: resetPassword });
    if (ok) {
      setResetFor(null);
      setResetPassword("");
    }
  }

  if (loading) return <p className="text-gray-500">Loading…</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Users</h1>
        <button
          onClick={() => { setShowNew(true); setError(null); }}
          className="px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
        >
          + New User
        </button>
      </div>

      {showNew && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-semibold mb-4">New User</h2>
            <form onSubmit={createUser} className="space-y-3">
              <input
                required
                placeholder="Full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <input
                required
                type="email"
                placeholder="Email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <input
                required
                type="password"
                minLength={8}
                placeholder="Password (min 8 characters)"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              >
                <option value="user">User</option>
                <option value="admin">Administrator</option>
              </select>
              {error && <p className="text-sm text-red-600">{error}</p>}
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

      {resetFor && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-semibold mb-4">Reset password — {resetFor.name}</h2>
            <form onSubmit={submitReset} className="space-y-3">
              <input
                required
                type="password"
                minLength={8}
                placeholder="New password (min 8 characters)"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-lg text-sm font-semibold transition-colors"
                  style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => { setResetFor(null); setResetPassword(""); }}
                  className="flex-1 border border-gray-300 py-2 rounded-lg text-sm hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-200 bg-gray-50">
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Email</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium">Estimates</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-gray-100 last:border-0">
                <td className="px-5 py-3 font-medium text-gray-900">
                  {u.name}
                  {u.id === currentUserId && <span className="ml-2 text-xs text-gray-400">(you)</span>}
                </td>
                <td className="px-5 py-3 text-gray-500">{u.email}</td>
                <td className="px-5 py-3">
                  <select
                    value={u.role}
                    disabled={u.id === currentUserId}
                    onChange={(e) => patchUser(u.id, { role: e.target.value })}
                    className="border border-gray-200 rounded-lg px-2 py-1 text-xs disabled:opacity-50 disabled:bg-gray-50"
                  >
                    <option value="user">User</option>
                    <option value="admin">Administrator</option>
                  </select>
                </td>
                <td className="px-5 py-3 text-gray-500">{u._count?.ownedEstimates ?? 0}</td>
                <td className="px-5 py-3">
                  <button
                    disabled={u.id === currentUserId}
                    onClick={() => patchUser(u.id, { isActive: !u.isActive })}
                    className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors disabled:cursor-not-allowed ${
                      u.isActive ? "bg-green-100 text-green-700" : "bg-gray-200 text-gray-500"
                    }`}
                    title={u.id === currentUserId ? "" : u.isActive ? "Click to deactivate" : "Click to activate"}
                  >
                    {u.isActive ? "active" : "disabled"}
                  </button>
                </td>
                <td className="px-5 py-3 text-right whitespace-nowrap">
                  <button
                    onClick={() => setResetFor(u)}
                    className="text-xs text-gray-500 hover:text-[#1E293B] px-2"
                  >
                    Reset password
                  </button>
                  <button
                    disabled={u.id === currentUserId}
                    onClick={() => deleteUser(u)}
                    className="text-gray-400 hover:text-red-500 text-sm px-2 disabled:opacity-30"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
