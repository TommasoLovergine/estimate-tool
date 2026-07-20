"use client";

import { useEffect, useState } from "react";

type Member = {
  id: string;
  role: string; // editor | viewer
  user: { id: string; name: string; email: string };
};

type Props = {
  estimateId: string;
  owner: { id: string; name: string } | null;
  onClose: () => void;
};

export default function ShareDialog({ estimateId, owner, onClose }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch(`/api/estimates/${estimateId}/members`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        setMembers(Array.isArray(data) ? data : []);
        setLoading(false);
      });
  }, [estimateId]);

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const res = await fetch(`/api/estimates/${estimateId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const body = await res.json();
    setPending(false);
    if (!res.ok) {
      setError(body.error ?? "Failed to add member");
      return;
    }
    setMembers((prev) => [...prev.filter((m) => m.id !== body.id), body]);
    setEmail("");
  }

  async function changeRole(member: Member, newRole: string) {
    const res = await fetch(`/api/estimates/${estimateId}/members/${member.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    if (res.ok) {
      const updated = await res.json();
      setMembers((prev) => prev.map((m) => (m.id === member.id ? updated : m)));
    }
  }

  async function removeMember(member: Member) {
    const res = await fetch(`/api/estimates/${estimateId}/members/${member.id}`, {
      method: "DELETE",
    });
    if (res.ok) setMembers((prev) => prev.filter((m) => m.id !== member.id));
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-lg font-semibold">Share estimate</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Editors can modify the estimate; viewers can only read it.
        </p>

        <form onSubmit={addMember} className="flex gap-2 mb-4">
          <input
            required
            type="email"
            placeholder="Colleague's email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="border border-gray-300 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          >
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
          </select>
          <button
            type="submit"
            disabled={pending}
            className="px-3 py-2 rounded-lg text-sm font-semibold disabled:opacity-60"
            style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
          >
            Add
          </button>
        </form>
        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

        <div className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
          {owner && (
            <div className="flex items-center justify-between px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-gray-900">{owner.name}</p>
                <p className="text-xs text-gray-400">Owner</p>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">owner</span>
            </div>
          )}
          {loading ? (
            <p className="px-3 py-2.5 text-sm text-gray-400">Loading…</p>
          ) : members.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-gray-400">Not shared with anyone yet.</p>
          ) : (
            members.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-gray-900">{m.user.name}</p>
                  <p className="text-xs text-gray-400">{m.user.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={m.role}
                    onChange={(e) => changeRole(m, e.target.value)}
                    className="border border-gray-200 rounded-lg px-2 py-1 text-xs"
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    onClick={() => removeMember(m)}
                    className="text-gray-400 hover:text-red-500 text-sm px-1"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
