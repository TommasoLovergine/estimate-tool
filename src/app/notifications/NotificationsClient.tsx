"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Notification = {
  id: string;
  type: string; // mention | comment | share | change
  message: string;
  estimateId: string | null;
  readAt: string | null;
  createdAt: string;
};

const TYPE_ICONS: Record<string, string> = {
  mention: "@",
  comment: "💬",
  share: "🤝",
  change: "✏️",
};

// Deep-link each notification type to the most useful tab
function targetUrl(n: Notification) {
  if (!n.estimateId) return null;
  if (n.type === "mention" || n.type === "comment") return `/estimates/${n.estimateId}?tab=comments`;
  if (n.type === "change") return `/estimates/${n.estimateId}?tab=history`;
  return `/estimates/${n.estimateId}`;
}

export default function NotificationsClient() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        setNotifications(Array.isArray(data) ? data : []);
        setLoading(false);
      });
  }, []);

  async function markRead(ids: string[]) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    setNotifications((prev) =>
      prev.map((n) => (ids.includes(n.id) ? { ...n, readAt: new Date().toISOString() } : n))
    );
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    setNotifications((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() }))
    );
  }

  function open(n: Notification) {
    if (!n.readAt) markRead([n.id]);
    const url = targetUrl(n);
    if (url) router.push(url);
  }

  const unread = notifications.filter((n) => !n.readAt).length;

  if (loading) return <p className="text-gray-500">Loading…</p>;

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">
          Notifications
          {unread > 0 && <span className="ml-2 text-sm font-medium text-gray-400">({unread} unread)</span>}
        </h1>
        {unread > 0 && (
          <button
            onClick={markAllRead}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50 bg-white"
          >
            Mark all as read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg">No notifications.</p>
          <p className="text-sm mt-1">Mentions, comments and changes on your estimates will show up here.</p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100 overflow-hidden">
          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => open(n)}
              className={`w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors ${
                n.readAt ? "" : "bg-amber-50/60"
              }`}
            >
              <span className="text-base w-6 text-center shrink-0 mt-0.5">
                {TYPE_ICONS[n.type] ?? "•"}
              </span>
              <span className="flex-1">
                <span className={`text-sm block ${n.readAt ? "text-gray-500" : "text-gray-900 font-medium"}`}>
                  {n.message}
                </span>
                <span className="text-xs text-gray-400">
                  {new Date(n.createdAt).toLocaleString("it-IT", {
                    day: "2-digit", month: "2-digit", year: "numeric",
                    hour: "2-digit", minute: "2-digit",
                  })}
                </span>
              </span>
              {!n.readAt && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 mt-2" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
