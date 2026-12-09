import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data";
import { AttendanceWidget } from "./AttendanceWidget";
import { DashboardTicketLog } from "./DashboardTicketLog";
import { EditProfileButton } from "./EditProfileButton";
import { ChangePasswordButton } from "./ChangePasswordButton";
import { StatusBadge, HalfShiftBadge } from "@/components/StatusBadge";
import { Avatar } from "@/components/Avatar";
import { formatDate, formatMonthLabel, formatTime, formatTimeOfDay, hoursBetween, shiftMonthKey } from "@/lib/format";
import { buildAttendanceHistory } from "@/lib/hours";
import { leaveDatesSet, isHalfShift } from "@/lib/payroll";
import type { Attendance, LeaveRequest } from "@/lib/types";
import {
  IdCard,
  Phone,
  MapPin,
  Building2,
  CalendarDays,
  Clock,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: { month?: string } }) {
  const profile = await getCurrentProfile();
  const supabase = createClient();

  const today = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
  const currentMonthKey = today.slice(0, 7);
  const requestedMonth =
    searchParams.month && /^\d{4}-\d{2}$/.test(searchParams.month) ? searchParams.month : currentMonthKey;
  const monthKey = requestedMonth > currentMonthKey ? currentMonthKey : requestedMonth; // no browsing into the future
  const [year, month] = monthKey.split("-").map(Number);
  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
  // The history walks up to today for the current month, or the whole month otherwise.
  const historyEnd = monthEnd > today ? today : monthEnd;
  // Yesterday..today, read separately so the check-in widget stays correct no
  // matter which month the history filter is on.
  const openWindowStart = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  const [{ data: openRows }, { data: monthRows }, { data: leaveData }] = await Promise.all([
    supabase
      .from("attendance")
      .select("*")
      .eq("user_id", profile.id)
      .gte("work_date", openWindowStart)
      .order("work_date", { ascending: false }),
    supabase
      .from("attendance")
      .select("*")
      .eq("user_id", profile.id)
      .gte("work_date", monthStart)
      .lte("work_date", monthEnd)
      .order("work_date", { ascending: false }),
    supabase.from("leave_requests").select("*").eq("user_id", profile.id).eq("status", "APPROVED"),
  ]);

  const openWindow = (openRows ?? []) as Attendance[];
  const history = (monthRows ?? []) as Attendance[];
  // Prefer a still-open shift (checked in, not yet checked out) over a strict
  // "work_date === today" match — an evening/night shift starting before midnight
  // is filed under yesterday's date, so a same-day-only lookup would show
  // "Check in" instead of "Check out" for someone still mid-shift after midnight.
  const todayRecord =
    openWindow.find((r) => r.check_in && !r.check_out) ?? openWindow.find((r) => r.work_date === today) ?? null;

  const presentDays = history.filter((r) => r.status !== "ABSENT").length;
  const approvedLeaveDates = leaveDatesSet((leaveData ?? []) as LeaveRequest[]);
  const attendanceHistory = buildAttendanceHistory(
    history,
    approvedLeaveDates,
    profile.off_days,
    monthStart,
    historyEnd
  );
  const monthLabel = formatMonthLabel(monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const nextMonthKey = shiftMonthKey(monthKey, 1);
  const nextDisabled = nextMonthKey > currentMonthKey;

  // A customer-support agent logs the day's tickets before they can check out —
  // the gate is scoped to the open shift's work day (handles overnight shifts).
  // A team lead is exempt even when flagged as support: they manage the team,
  // they don't solve tickets, so they get neither the gate nor the log widget.
  const isSupportAgent = profile.is_support && profile.role !== "TEAM_LEAD";
  const ticketDate = todayRecord?.work_date ?? today;
  let todayTickets: number | null = null;
  if (isSupportAgent) {
    const { data: tr } = await supabase
      .from("ticket_reports")
      .select("tickets_solved")
      .eq("user_id", profile.id)
      .eq("work_date", ticketDate)
      .maybeSingle();
    todayTickets = tr ? (tr.tickets_solved as number) : null;
  }
  const blockCheckout =
    isSupportAgent && !!todayRecord?.check_in && !todayRecord?.check_out && todayTickets === null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy">
          Hi, {profile.full_name.split(" ")[0]} 👋
        </h1>
        <p className="mt-1 text-sm text-slate-500">{formatDate(today)}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <AttendanceWidget today={todayRecord} blockCheckout={blockCheckout} />
          {isSupportAgent && (
            <DashboardTicketLog
              workDate={ticketDate}
              loggedCount={todayTickets}
              hasCheckedIn={!!todayRecord?.check_in}
            />
          )}
        </div>

        {/* Profile card */}
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <Avatar name={profile.full_name} src={profile.avatar_url} size={52} />
              <div>
                <div className="font-semibold text-navy">{profile.full_name}</div>
                <div className="text-sm text-slate-400">
                  {profile.position || "Employee"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              <ChangePasswordButton />
              <EditProfileButton profile={profile} />
            </div>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <Detail icon={<IdCard className="h-4 w-4" />} value={profile.cnic} />
            <Detail icon={<Phone className="h-4 w-4" />} value={profile.phone} />
            <Detail icon={<Building2 className="h-4 w-4" />} value={profile.department} />
            <Detail
              icon={<Clock className="h-4 w-4" />}
              value={`Shift ${formatTimeOfDay(profile.shift_start)} – ${formatTimeOfDay(profile.shift_end)}`}
            />
            <Detail icon={<MapPin className="h-4 w-4" />} value={profile.address} />
          </dl>
        </div>
      </div>

      {/* History */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <div className="flex items-center gap-2 font-semibold text-navy">
              <CalendarDays className="h-4 w-4 text-slate-400" /> Attendance
            </div>
            <span className="text-xs text-slate-400">
              {presentDays} present in {monthLabel}
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            <Link
              href={`/dashboard?month=${prevMonthKey}`}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-navy"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="min-w-[8rem] text-center text-sm font-semibold text-navy">{monthLabel}</span>
            {nextDisabled ? (
              <span className="flex h-8 w-8 items-center justify-center text-slate-200">
                <ChevronRight className="h-4 w-4" />
              </span>
            ) : (
              <Link
                href={`/dashboard?month=${nextMonthKey}`}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-navy"
              >
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
        {history.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-400">No attendance recorded in {monthLabel}.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-6 py-3 font-medium">Date</th>
                <th className="px-6 py-3 font-medium">Check-in</th>
                <th className="px-6 py-3 font-medium">Check-out</th>
                <th className="px-6 py-3 font-medium">Hours</th>
                <th className="px-6 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {attendanceHistory.map((entry) => {
                const r = entry.record;
                const status = entry.isOnLeave ? "ON_LEAVE" : r ? r.status : entry.isRestDay ? "REST_DAY" : "ABSENT";
                return (
                  <tr key={entry.date} className={`text-slate-600 ${entry.isOnLeave ? "bg-blue-50" : ""}`}>
                    <td className="px-6 py-3 font-medium text-navy">
                      {formatDate(entry.date)}
                      {entry.isRestDay && !entry.isOnLeave && (
                        <span className="ml-2 text-xs font-normal text-violet-500">Weekend</span>
                      )}
                    </td>
                    <td className="px-6 py-3">{entry.isOnLeave ? "—" : formatTime(r?.check_in ?? null)}</td>
                    <td className="px-6 py-3">{entry.isOnLeave ? "—" : formatTime(r?.check_out ?? null)}</td>
                    <td className="px-6 py-3">
                      {entry.isOnLeave ? "—" : hoursBetween(r?.check_in ?? null, r?.check_out ?? null)}
                    </td>
                    <td className="px-6 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={status} />
                        {!entry.isOnLeave && r && isHalfShift(r.check_in, r.check_out) && <HalfShiftBadge />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Detail({ icon, value }: { icon: React.ReactNode; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 text-slate-600">
      <span className="mt-0.5 text-slate-400">{icon}</span>
      <span>{value}</span>
    </div>
  );
}
