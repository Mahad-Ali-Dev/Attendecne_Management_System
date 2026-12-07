"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/Avatar";
import { SignOutButton } from "@/components/SignOutButton";
import { NotificationBell } from "@/components/NotificationBell";
import { getMyNotifications, markAllNotificationsRead, markNotificationRead } from "@/app/actions/notifications";
import type { Notification, Profile } from "@/lib/types";
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  BarChart3,
  Wallet,
  CalendarOff,
  LifeBuoy,
  Activity,
  Download,
  FileBarChart,
  Ticket,
  Menu,
  X,
} from "lucide-react";

// Long on purpose: this is only a fallback for "sitting on one page for a
// while" — every normal navigation already re-fetches notifications for
// free via the layout's own server-side fetch, so this doesn't need to be
// fast. Also fires once for the whole sidebar (see below) rather than once
// per bell.
const NOTIFICATION_POLL_MS = 300_000;

function navItems(isAdmin: boolean, isSupport: boolean, isTeamLead: boolean, isHR: boolean) {
  // Admins don't check in/out, so the personal dashboard & hours tracker aren't for them.
  if (isAdmin) {
    return [
      { href: "/admin", label: "Admin", icon: ShieldCheck },
      { href: "/admin/employees", label: "Employees", icon: Users },
      { href: "/admin/productivity", label: "Productivity", icon: Activity },
      { href: "/admin/salary", label: "Salary", icon: Wallet },
      { href: "/admin/reports", label: "Reports", icon: FileBarChart },
      { href: "/admin/tickets", label: "Tickets", icon: Ticket },
      { href: "/admin/leave", label: "Leave", icon: CalendarOff },
      { href: "/admin/support", label: "Support", icon: LifeBuoy },
      { href: "/admin/downloads", label: "Tracker", icon: Download },
    ];
  }
  // HR prepares salary slips for admin approval, and can look at employee data
  // (employees, productivity, tickets) read-only to base them on.
  if (isHR) {
    return [
      { href: "/hr/employees", label: "Employees", icon: Users },
      { href: "/hr/productivity", label: "Productivity", icon: Activity },
      { href: "/hr/salary", label: "Salary", icon: Wallet },
      { href: "/hr/tickets", label: "Tickets", icon: Ticket },
    ];
  }
  return [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    // Team leads get a view of their own team, plus a read-only team-tickets
    // report (they don't solve tickets, so no personal ticket log).
    ...(isTeamLead
      ? [
          { href: "/dashboard/team", label: "My Team", icon: Users },
          { href: "/dashboard/team/tickets", label: "Team tickets", icon: Ticket },
        ]
      : []),
    { href: "/dashboard/hours", label: "Monthly Hours", icon: BarChart3 },
    { href: "/dashboard/productivity", label: "Productivity", icon: Activity },
    { href: "/dashboard/salary", label: "Salary Slip", icon: Wallet },
    { href: "/dashboard/leave", label: "Leave", icon: CalendarOff },
    // Only customer-support agents who aren't team leads log their own tickets.
    ...(isSupport && !isTeamLead ? [{ href: "/dashboard/tickets", label: "Tickets", icon: Ticket }] : []),
    { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
    { href: "/dashboard/downloads", label: "Tracker", icon: Download },
  ];
}

function isActive(pathname: string, href: string) {
  // "/admin/employees" (and HR's "/hr/employees") also cover their per-employee detail sub-route.
  if (href === "/admin/employees" || href === "/hr/employees") return pathname.startsWith(href);
  return pathname === href;
}

export function Sidebar({
  profile,
  notifications: initialNotifications = [],
}: {
  profile: Profile;
  notifications?: Notification[];
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState(initialNotifications);
  const isAdmin = profile.role === "ADMIN";
  const isHR = profile.role === "HR";
  const items = navItems(isAdmin, profile.is_support, profile.role === "TEAM_LEAD", isHR);
  const homeHref = isAdmin ? "/admin" : isHR ? "/hr" : "/dashboard";
  const roleLabel = isAdmin ? "Administrator" : isHR ? "HR" : profile.position || "Employee";

  // One shared poll for both bell instances below (desktop + mobile) — they
  // used to each run their own interval, silently doubling notification
  // request volume since both always show the same data anyway.
  useEffect(() => {
    const interval = setInterval(async () => {
      setNotifications(await getMyNotifications());
    }, NOTIFICATION_POLL_MS);
    return () => clearInterval(interval);
  }, []);

  function handleMarkRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)));
    markNotificationRead(id);
  }

  function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })));
    markAllNotificationsRead();
  }

  // The same navigation is drawn twice: in the desktop sidebar and in the mobile
  // drawer. The sidebar is narrow, so it gets the compact header (smaller logo,
  // tighter padding) to keep the logo and the bell on one row; the roomier
  // drawer keeps the large logo.
  const renderBody = (compact: boolean) => (
    <div className="flex h-full flex-col">
      <div className={`flex items-center justify-between py-6 ${compact ? "px-4" : "px-5"}`}>
        <Link href={homeHref} prefetch={false} onClick={() => setOpen(false)}>
          <Logo size={compact ? "md" : "lg"} />
        </Link>
        <NotificationBell
          notifications={notifications}
          onMarkRead={handleMarkRead}
          onMarkAllRead={handleMarkAllRead}
          align="left"
        />
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              isActive(pathname, href)
                ? "bg-brand-50 text-brand-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-navy"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={profile.full_name} src={profile.avatar_url} size={38} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-navy" title={profile.full_name}>
              {profile.full_name}
            </div>
            <div className="truncate text-xs text-slate-400" title={roleLabel}>
              {roleLabel}
            </div>
          </div>
        </div>
        <div className="mt-3">
          <SignOutButton />
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/80 px-4 backdrop-blur md:hidden">
        <Link href={homeHref} prefetch={false}>
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          <NotificationBell
            notifications={notifications}
            onMarkRead={handleMarkRead}
            onMarkAllRead={handleMarkAllRead}
          />
          <button
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-navy"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-navy/30" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 bg-white shadow-soft">
            <button
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-navy"
            >
              <X className="h-5 w-5" />
            </button>
            {renderBody(false)}
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-sidebar border-r border-slate-200 bg-white md:block">
        {renderBody(true)}
      </aside>
    </>
  );
}
