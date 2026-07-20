"use client";

import { useEffect, useRef, useState } from "react";

type Collaborator = { id: string; name: string };
type Comment = {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string } | null;
};

type Props = {
  estimateId: string;
  collaborators: Collaborator[];
  ownerId: string | null;
};

// Wrap known @Name occurrences in a highlight span
function renderBody(body: string, collaborators: Collaborator[]) {
  let parts: (string | React.ReactNode)[] = [body];
  const sorted = [...collaborators].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    const tag = `@${c.name}`;
    parts = parts.flatMap((part, i) => {
      if (typeof part !== "string" || !part.includes(tag)) return [part];
      const pieces = part.split(tag);
      const out: (string | React.ReactNode)[] = [];
      pieces.forEach((piece, j) => {
        out.push(piece);
        if (j < pieces.length - 1) {
          out.push(
            <span key={`${c.id}-${i}-${j}`} className="text-[#1E293B] bg-amber-100 rounded px-0.5 font-medium">
              {tag}
            </span>
          );
        }
      });
      return out;
    });
  }
  return parts;
}

export default function CommentsPanel({ estimateId, collaborators, ownerId }: Props) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [picked, setPicked] = useState<Collaborator[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    Promise.all([
      fetch(`/api/estimates/${estimateId}/comments`).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
    ]).then(([data, meData]) => {
      setComments(Array.isArray(data) ? data : []);
      setMe(meData);
      setLoading(false);
    });
  }, [estimateId]);

  function onBodyChange(value: string) {
    setBody(value);
    const caret = textareaRef.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const match = before.match(/(?:^|\s)@([\w]*)$/);
    setMentionQuery(match ? match[1].toLowerCase() : null);
  }

  function pickMention(c: Collaborator) {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? body.length;
    const before = body.slice(0, caret).replace(/@[\w]*$/, `@${c.name} `);
    setBody(before + body.slice(caret));
    setPicked((prev) => (prev.some((p) => p.id === c.id) ? prev : [...prev, c]));
    setMentionQuery(null);
    el?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    // Only names still present in the text count as mentions
    const mentionUserIds = picked.filter((p) => body.includes(`@${p.name}`)).map((p) => p.id);
    const res = await fetch(`/api/estimates/${estimateId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, mentionUserIds }),
    });
    setPending(false);
    if (res.ok) {
      const comment = await res.json();
      setComments((prev) => [...prev, comment]);
      setBody("");
      setPicked([]);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this comment?")) return;
    const res = await fetch(`/api/estimates/${estimateId}/comments/${id}`, { method: "DELETE" });
    if (res.ok) setComments((prev) => prev.filter((c) => c.id !== id));
  }

  const suggestions =
    mentionQuery === null
      ? []
      : collaborators.filter(
          (c) => c.id !== me?.id && c.name.toLowerCase().includes(mentionQuery)
        );

  const canDelete = (c: Comment) =>
    !!me && (c.author?.id === me.id || me.role === "admin" || ownerId === me.id);

  if (loading) return <p className="text-gray-500 text-sm">Loading comments…</p>;

  return (
    <div className="max-w-2xl">
      {comments.length === 0 ? (
        <p className="text-sm text-gray-400 mb-4">No comments yet. Start the discussion below.</p>
      ) : (
        <div className="space-y-3 mb-5">
          {comments.map((c) => (
            <div key={c.id} className="bg-white border border-gray-200 rounded-xl px-4 py-3">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900">
                    {c.author?.name ?? "Deleted user"}
                  </span>
                  <span className="text-xs text-gray-400">
                    {new Date(c.createdAt).toLocaleString("it-IT", {
                      day: "2-digit", month: "2-digit", year: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })}
                  </span>
                </div>
                {canDelete(c) && (
                  <button
                    onClick={() => remove(c.id)}
                    className="text-gray-300 hover:text-red-500 text-xs px-1"
                  >
                    ✕
                  </button>
                )}
              </div>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">
                {renderBody(c.body, collaborators)}
              </p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="relative">
        {suggestions.length > 0 && (
          <div className="absolute bottom-full mb-1 left-0 bg-white border border-gray-200 rounded-lg shadow-lg z-10 w-64 overflow-hidden">
            {suggestions.slice(0, 6).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => pickMention(c)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50"
              >
                @{c.name}
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => onBodyChange(e.target.value)}
          placeholder="Write a comment… Use @ to mention a collaborator"
          rows={3}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B] resize-none bg-white"
        />
        <div className="flex justify-end mt-2">
          <button
            type="submit"
            disabled={pending || !body.trim()}
            className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
            style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
          >
            Comment
          </button>
        </div>
      </form>
    </div>
  );
}
