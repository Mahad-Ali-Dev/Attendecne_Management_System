import Link from "next/link";
import { requireAdmin } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetchAll";
import { StatCard } from "@/components/StatCard";
import { PayrollTable } from "./PayrollTable";
import { formatCurrency, formatMonthLabel, monthKeyOf, pktNow, shiftMonthKey } from "@/lib/format";
import { isOnRosterInMonth, userIdsWithRecords } from "@/lib/roster";
import type { Attendance, LeaveRequest, Profile, SalarySlip, TicketReport } from "@/lib/types";
import { Users, CheckCircle2, Clock3, Wallet, ChevronLeft, ChevronRight } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminSalaryPage({
  searchParams,
}: {
  searchParams: { month?: string };
}) {
  await requireAdmin();
  const supabase = createClient();

  const currentMonthKey = monthKeyOf(pktNow());
  const requested = searchParams.month && /^\d{4}-\d{2}$/.test(searchParams.month) ? searchParams.month : currentMonthKey;
  const monthKey = requested > currentMonthKey ? currentMonthKey : requested; // no browsing into the future

  const [year, month] = monthKey.split("-").map(Number);
  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;

  // Every query pages through its results: Supabase returns at most 1000 rows per
  // request, and a month of attendance (or the full slip history) across the whole
  // team would otherwise be silently truncated — undercounting present days and
  // making this page's figures disagree with the employee's own report.
  // The editor only summarises the viewed month, so attendance and tickets are
  // scoped to it rather than loading a wide window the table never reads.
  const [profiles, slips, attendance, leaveRequests, tickets] = await Promise.all([
    fetchAll<Profile>((from, to) =>
      supabase.from("profiles").select("*").neq("role", "ADMIN").order("full_name").order("id").range(from, to),
    ),
    // Every slip, every employee — the table picks out each person's slip for the
    // viewed month on the client.
    fetchAll<SalarySlip>((from, to) =>
      supabase.from("salary_slips").select("*").order("month", { ascending: false }).order("id").range(from, to),
    ),
    fetchAll<Attendance>((from, to) =>
      supabase
        .from("attendance")
        .select("*")
        .gte("work_date", monthStart)
        .lte("work_date", monthEnd)
        .order("id")
        .range(from, to),
    ),
    fetchAll<LeaveRequest>((from, to) =>
      supabase.from("leave_requests").select("*").eq("status", "APPROVED").order("id").range(from, to),
    ),
    fetchAll<TicketReport>((from, to) =>
      supabase
        .from("ticket_reports")
        .select("*")
        .gte("work_date", monthStart)
        .lte("work_date", monthEnd)
        .order("id")
        .range(from, to),
    ),
  ]);

  // Someone disabled before this month began is no longer on payroll for it, and
  // someone who joined after it wasn't yet; the month they left (and every
  // earlier one) still lists them. Anyone with attendance, tickets or a slip in
  // the month is listed whatever their profile date says.
  const monthSlips = slips.filter((s) => s.month.slice(0, 7) === monthKey);
  const hasRecord = userIdsWithRecords(attendance, tickets, monthSlips);
  const employees = profiles.filter((e) => isOnRosterInMonth(e, monthKey, hasRecord.has(e.id)));

  // The totals follow the table: a slip only counts for someone who is listed.
  const rosterIds = new Set(employees.map((e) => e.id));
  const slipsThisMonth = monthSlips.filter((s) => rosterIds.has(s.user_id));
  // Only an approved slip counts as paid / final; a PENDING one is still an HR
  // submission waiting for approval, so it's shown separately and left out of
  // the paid-out total.
  const approvedThisMonth = slipsThisMonth.filter((s) => s.status === "APPROVED");
  const paidCount = approvedThisMonth.length;
  const awaitingApproval = slipsThisMonth.filter((s) => s.status === "PENDING").length;
  const totalPayroll = approvedThisMonth.reduce(
    (sum, s) => sum + s.basic_salary + s.allowances + (s.performance_bonus ?? 0) + (s.ticket_bonus ?? 0) - s.deductions,
    0
  );

  const monthLabel = formatMonthLabel(monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const nextMonthKey = shiftMonthKey(monthKey, 1);
  const nextDisabled = nextMonthKey > currentMonthKey;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Salary</h1>
          <p className="mt-1 text-sm text-slate-500">Who&apos;s been paid this month, and who&apos;s still pending.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          <Link
            href={`/admin/salary?month=${prevMonthKey}`}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-navy"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-[9rem] text-center text-sm font-semibold text-navy">{monthLabel}</span>
          {nextDisabled ? (
            <span className="flex h-8 w-8 items-center justify-center text-slate-200">
              <ChevronRight className="h-4 w-4" />
            </span>
          ) : (
            <Link
              href={`/admin/salary?month=${nextMonthKey}`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-navy"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={<Users className="h-5 w-5" />} label="Employees" value={employees.length} />
        <StatCard
          icon={<CheckCircle2 className="h-5 w-5" />}
          label="Paid"
          value={paidCount}
          accent="text-emerald-600"
        />
        <StatCard
          icon={<Clock3 className="h-5 w-5" />}
          label="Awaiting approval"
          value={awaitingApproval}
          accent={awaitingApproval > 0 ? "text-amber-600" : "text-navy"}
        />
        <StatCard
          icon={<Wallet className="h-5 w-5" />}
          label="Paid out"
          value={formatCurrency(totalPayroll)}
          accent="text-brand-600"
        />
      </div>

      <PayrollTable
        employees={employees}
        month={monthKey}
        slips={slips}
        attendance={attendance}
        leaveRequests={leaveRequests}
        tickets={tickets}
      />
    </div>
  );
}
