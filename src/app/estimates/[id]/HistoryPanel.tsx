"use client";

import { useEffect, useState } from "react";

type Revision = {
  id: string;
  changes: string; // JSON array of labels
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string } | null;
};

type Props = {
  estimateId: string;
  canEdit: boolean;
};

const fmtDate = (d: string) =>
  new Date(d).toLocaleString("it-IT", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });

export default function HistoryPanel({ estimateId, canEdit }: Props) {
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch(`/api/estimates/${estimateId}/revisions`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        setRevisions(Array.isArray(data) ? data : []);
        setLoading(false);
      });
  }, [estimateId]);

  async function restore(rev: Revision) {
    if (
      !confirm(
        `Restore the estimate to the version of ${fmtDate(rev.updatedAt)}? Current content will be replaced (a new revision is saved first, so nothing is lost).`
      )
    )
      return;
    setRestoring(rev.id);
    const res = await fetch(`/api/estimates/${estimateId}/revisions/${rev.id}/restore`, {
      method: "POST",
    });
    if (res.ok) {
      window.location.reload();
    } else {
      const body = await res.json().catch(() => null);
      alert(body?.error ?? "Restore failed");
      setRestoring(null);
    }
  }

  if (loading) return <p className="text-gray-500 text-sm">Loading history…</p>;
  if (revisions.length === 0)
    return (
      <p className="text-sm text-gray-400">
        No changes recorded yet. Edits made from now on will appear here.
      </p>
    );

  return (
    <div className="max-w-2xl space-y-3">
      {revisions.map((rev, idx) => {
        const labels: string[] = JSON.parse(rev.changes);
        const isExpanded = expanded.has(rev.id);
        const visible = isExpanded ? labels : labels.slice(0, 4);
        return (
          <div key={rev.id} className="bg-white border border-gray-200 rounded-xl px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-sm font-semibold text-gray-900">
                  {rev.user?.name ?? "Deleted user"}
                </span>
                <span className="text-xs text-gray-400 ml-2">{fmtDate(rev.updatedAt)}</span>
                {idx === 0 && (
                  <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
                    latest
                  </span>
                )}
              </div>
              {canEdit && idx > 0 && (
                <button
                  onClick={() => restore(rev)}
                  disabled={restoring !== null}
                  className="text-xs border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50 disabled:opacity-50"
                >
                  {restoring === rev.id ? "Restoring…" : "Restore"}
                </button>
              )}
            </div>
            <ul className="text-sm text-gray-600 space-y-0.5">
              {visible.map((label, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-gray-300">•</span>
                  {label}
                </li>
              ))}
            </ul>
            {labels.length > 4 && (
              <button
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(rev.id)) next.delete(rev.id);
                    else next.add(rev.id);
                    return next;
                  })
                }
                className="text-xs text-gray-400 hover:text-gray-600 mt-1"
              >
                {isExpanded ? "Show less" : `+${labels.length - 4} more changes`}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
