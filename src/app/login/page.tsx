"use client";

import { useState } from "react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      // Full reload so the server-rendered header picks up the session
      window.location.href = "/";
    } else {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Login failed");
      setPending(false);
    }
  }

  return (
    <div className="flex items-center justify-center py-24">
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-8 w-full max-w-sm">
        <div className="flex items-center gap-3 mb-6">
          <svg width="32" height="32" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="28" height="28" rx="4" fill="#F59E0B" />
            <polygon points="14,4 24,22 4,22" fill="#1E293B" />
          </svg>
          <div>
            <p className="font-bold text-gray-900 leading-tight">Estimate Studio</p>
          </div>
        </div>

        <h1 className="text-lg font-semibold mb-4">Sign in</h1>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            required
            type="email"
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          <input
            required
            type="password"
            autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={pending}
            className="w-full py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60"
            style={{ backgroundColor: "#F59E0B", color: "#1E293B" }}
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="text-xs text-gray-400 mt-4">
          No account? Ask an administrator to create one for you.
        </p>
      </div>
    </div>
  );
}
