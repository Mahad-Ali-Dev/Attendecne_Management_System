import Link from "next/link";
import { requireHR } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/StatCard";
import { PayrollTable } from "@/app/admin/salary/PayrollTable";
import { formatMonthLabel, isActiveInMonth, monthKeyOf, pktNow, shiftMonthKey } from "@/lib/format";
import type { Attendance, LeaveRequest, Profile, SalarySlip, TicketReport } from "@/lib/types";
import { Users, CheckCircle2, Clock3, FileText, ChevronLeft, ChevronRight } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * HR salary workspace. HR prepares each employee's monthly slip exactly the way
 * an admin does, but saving here only submits it for approval (status PENDING) —
 * an admin reviews and approves it on the admin Salary page before it's final
 * and visible to the employee.
 *
 * HR isn't an admin, so it has no RLS access to these tables; every read here
 * goes through the service-role client after requireHR() has verified the role.
 */
export default async function HRSalaryPage({
  searchParams,
}: {
  searchParams: { month?: string };
}) {
  await requireHR();
  const supabase = createAdminClient();

  const currentMonthKey = monthKeyOf(pktNow());
  const requested = searchParams.month && /^\d{4}-\d{2}$/.test(searchParams.month) ? searchParams.month : currentMonthKey;
  const monthKey = requested > currentMonthKey ? currentMonthKey : requested; // no browsing into the future

  const salaryLookback = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);

  const [{ data: profilesData }, { data: slipsData }, { data: attData }, { data: leaveData }, { data: ticketData }] =
    await Promise.all([
      supabase.from("profiles").select("*").neq("role", "ADMIN").neq("role", "HR").order("full_name"),
      supabase.from("salary_slips").select("*").order("month", { ascending: false }),
      supabase.from("attendance").select("*").gte("work_date", salaryLookback),
      supabase.from("leave_requests").select("*").eq("status", "APPROVED"),
      supabase.from("ticket_reports").select("*").gte("work_date", salaryLookback),
    ]);

  const employees = ((profilesData ?? []) as Profile[]).filter((e) => isActiveInMonth(e.disabled_at, monthKey));
  const slips = (slipsData ?? []) as SalarySlip[];
  const attendance = (attData ?? []) as Attendance[];
  const leaveRequests = (leaveData ?? []) as LeaveRequest[];
  const tickets = (ticketData ?? []) as TicketReport[];

  const slipsThisMonth = slips.filter((s) => s.month.slice(0, 7) === monthKey);
  const approvedCount = slipsThisMonth.filter((s) => s.status === "APPROVED").length;
  const pendingCount = slipsThisMonth.filter((s) => s.status === "PENDING").length;
  const notSubmitted = Math.max(0, employees.length - slipsThisMonth.length);

  const monthLabel = formatMonthLabel(monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const nextMonthKey = shiftMonthKey(monthKey, 1);
  const nextDisabled = nextMonthKey > currentMonthKey;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Salary</h1>
          <p className="mt-1 text-sm text-slate-500">
            Prepare each employee&apos;s slip and submit it for admin approval.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          <Link
            href={`/hr/salary?month=${prevMonthKey}`}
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
              href={`/hr/salary?month=${nextMonthKey}`}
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
          label="Approved"
          value={approvedCount}
          accent="text-emerald-600"
        />
        <StatCard
          icon={<Clock3 className="h-5 w-5" />}
          label="Awaiting approval"
          value={pendingCount}
          accent={pendingCount > 0 ? "text-amber-600" : "text-navy"}
        />
        <StatCard
          icon={<FileText className="h-5 w-5" />}
          label="Not submitted"
          value={notSubmitted}
          accent={notSubmitted > 0 ? "text-slate-600" : "text-navy"}
        />
      </div>

      <PayrollTable
        mode="hr"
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
