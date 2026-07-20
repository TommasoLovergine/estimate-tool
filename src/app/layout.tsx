import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import UserMenu from "./UserMenu";
import NotificationsBell from "./NotificationsBell";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Estimate Studio",
  description: "Build and manage project estimates",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const unreadCount = user
    ? await prisma.notification.count({ where: { userId: user.id, readAt: null } })
    : 0;

  const navLinks = [
    { href: "/",           label: "Estimates" },
    { href: "/templates",  label: "Templates" },
    { href: "/role-types", label: "Roles & Rates" },
    ...(user?.role === "admin" ? [{ href: "/admin/users", label: "Users" }] : []),
  ];

  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-gray-50 text-gray-900">
        <header style={{ backgroundColor: "#1E293B" }} className="px-6 py-0 flex items-stretch">
          {/* Logo / brand */}
          <Link href="/" className="flex items-center gap-3 py-3 pr-8 border-r border-white/10 shrink-0">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="28" height="28" rx="4" fill="#F59E0B"/>
              <polygon points="14,4 24,22 4,22" fill="#1E293B"/>
            </svg>
            <span className="text-sm font-bold tracking-wide" style={{ color: "#F59E0B" }}>Estimate Studio</span>
          </Link>

          {/* Nav links */}
          {user && (
            <nav className="flex items-stretch gap-1 pl-6 text-sm font-medium">
              {navLinks.map(({ href, label }) => (
                <Link key={href} href={href}
                  className="flex items-center px-4 text-white/70 hover:text-white hover:bg-white/8 transition-colors border-b-2 border-transparent hover:border-[#F59E0B]">
                  {label}
                </Link>
              ))}
            </nav>
          )}

          <div className="flex-1" />

          {user && <NotificationsBell initialCount={unreadCount} />}
          {user && <UserMenu user={user} />}
        </header>

        <main className="flex-1 p-6 max-w-7xl mx-auto w-full">{children}</main>
      </body>
    </html>
  );
}
