"use client";

type Props = {
  user: { name: string; email: string; role: string };
};

export default function UserMenu({ user }: Props) {
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    // Full reload so the server-rendered header drops the session
    window.location.href = "/login";
  }

  return (
    <div className="flex items-center gap-3 py-3">
      <div className="text-right leading-tight">
        <p className="text-sm text-white/90 font-medium">{user.name}</p>
        <p className="text-[11px] text-white/40">
          {user.role === "admin" ? "Administrator" : user.email}
        </p>
      </div>
      <button
        onClick={logout}
        title="Sign out"
        className="text-white/50 hover:text-white text-sm border border-white/20 hover:border-white/50 rounded-lg px-3 py-1.5 transition-colors"
      >
        Sign out
      </button>
    </div>
  );
}
