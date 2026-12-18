import { requireHR } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/StatCard";
import { DateNav } from "@/components/DateNav";
import { ProductivityOverviewTable } from "@/app/admin/productivity/ProductivityOverviewTable";
import { pktNow } from "@/lib/format";
import { isOnRosterOnDate, userIdsWithRecords } from "@/lib/roster";
import type { AppActivity, Profile, ProductivitySession } from "@/lib/types";
import { Users, TrendingUp, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * HR's read-only productivity view: the admin overview table for a chosen day
 * (tracked time, productive vs unproductive, top app, per-app drill-down).
 * The admin-only review queues — categorizing sites and clearing flagged
 * sessions — are left out; HR just looks.
 *
 * HR has no RLS access to these tables; reads use the service-role client after
 * requireHR() has verified the role.
 */
export default async function HRProductivityPage({ searchParams }: { searchParams: { date?: string } }) {
  await requireHR();
  const supabase = createAdminClient();

  const todayKey = pktNow().toISOString().slice(0, 10);
  const requested = searchParams.date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date) ? searchParams.date : todayKey;
  const dateKey = requested > todayKey ? todayKey : requested; // no browsing into the future
  const nowPkt = pktNow();
  const nowMinutes = nowPkt.getUTCHours() * 60 + nowPkt.getUTCMinutes();

  const prevDate = new Date(Date.parse(`${dateKey}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const nextDate = new Date(Date.parse(`${dateKey}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const nextDisabled = nextDate > todayKey;

  const [{ data: profilesData }, { data: sessionsData }, { data: appsData }] = await Promise.all([
    supabase.from("profiles").select("*").neq("role", "ADMIN").neq("role", "HR").order("full_name"),
    supabase.from("productivity_sessions").select("*").eq("work_date", dateKey),
    // Desktop-agent per-app data — the "Top app" column and the drill-down modal's source.
    supabase.from("app_activity").select("*").eq("work_date", dateKey),
  ]);

  const sessions = (sessionsData ?? []) as ProductivitySession[];
  const apps = (appsData ?? []) as AppActivity[];
  // Who's listed for this day: a disabled employee is listed up to and including
  // the day they were disabled and not after, and someone who joined later isn't
  // listed for the days before they joined — unless they tracked something that day.
  const trackedIds = userIdsWithRecords(sessions, apps);
  const employees = ((profilesData ?? []) as Profile[]).filter((e) =>
    isOnRosterOnDate(e, dateKey, trackedIds.has(e.id))
  );

  const trackedCount = sessions.length;
  const flaggedCount = sessions.filter((s) => s.flagged_suspicious).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Productivity</h1>
          <p className="mt-1 text-sm text-slate-500">App activity tracked while your team is working.</p>
        </div>
        <DateNav
          basePath="/hr/productivity"
          dateKey={dateKey}
          prevDate={prevDate}
          nextDate={nextDate}
          nextDisabled={nextDisabled}
          todayKey={todayKey}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard icon={<Users className="h-5 w-5" />} label="Employees" value={employees.length} />
        <StatCard icon={<TrendingUp className="h-5 w-5" />} label="Tracked" value={trackedCount} accent="text-brand-600" />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          label="Flagged"
          value={flaggedCount}
          accent={flaggedCount > 0 ? "text-red-600" : "text-navy"}
        />
      </div>

      <ProductivityOverviewTable
        employees={employees}
        sessions={sessions}
        apps={apps}
        isToday={dateKey === todayKey}
        nowMinutes={nowMinutes}
        todayWeekday={nowPkt.getUTCDay()}
      />
    </div>
  );
}
