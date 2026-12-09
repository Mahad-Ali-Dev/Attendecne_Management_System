"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { upsertSalarySlip } from "./actions";
import { submitSalarySlipForApproval } from "@/app/hr/actions";
import { formatCurrency, pktNow } from "@/lib/format";
import {
  summarizeMonth,
  autoDeduction,
  autoBonus,
  dailyRate,
  leaveDatesSet,
  ticketBonus,
  extraTicketsFromDaily,
  TICKET_BONUS_RATE,
  TICKET_BONUS_START_DATE,
  HALF_SHIFT_HOURS,
} from "@/lib/payroll";
import type { Attendance, LeaveRequest, SalarySlip, TicketReport } from "@/lib/types";
import {
  Loader2,
  UserCheck,
  UserX,
  TrendingUp,
  CalendarCheck,
  CalendarOff,
  Wallet,
  RefreshCw,
  Ticket,
  AlertTriangle,
  Hourglass,
} from "lucide-react";

/**
 * The actual salary editing UI: attendance-vs-target breakdown, an
 * auto-calculated deduction suggestion, and the basic/allowances/deductions
 * inputs. Shared by the per-employee profile page and the company-wide
 * Salary page so editing behaves identically from either place.
 */
export function SalaryForm({
  employeeId,
  month,
  shiftStart,
  shiftEnd,
  offDays,
  attendance,
  leaveRequests = [],
  tickets = [],
  ticketTarget = 90,
  existingSlip,
  mode = "admin",
  onSaved,
}: {
  employeeId: string;
  month: string;
  shiftStart: string;
  shiftEnd: string;
  offDays?: number[];
  attendance: Attendance[];
  leaveRequests?: LeaveRequest[];
  /** The employee's ticket reports (one row per day) — drives the ticket bonus. */
  tickets?: TicketReport[];
  /** This employee's daily ticket target (tickets above it are "extra"). */
  ticketTarget?: number;
  existingSlip?: SalarySlip;
  /**
   * "admin" (default): saving finalizes the slip (APPROVED) in one step.
   * "hr": saving submits it for admin approval (PENDING).
   */
  mode?: "admin" | "hr";
  onSaved?: () => void;
}) {
  const router = useRouter();
  const todayKey = useMemo(() => pktNow().toISOString().slice(0, 10), []);
  // Each month stands on its own: basic and allowances come only from THIS
  // month's own slip (never carried forward from another month), so every month
  // is reviewed and entered fresh.
  const [basicSalary, setBasicSalary] = useState(existingSlip ? String(existingSlip.basic_salary) : "");
  const [allowances, setAllowances] = useState(existingSlip ? String(existingSlip.allowances) : "");
  // Deductions never carry forward — last month's shortfall has nothing to do with this one.
  const [deductions, setDeductions] = useState(existingSlip ? String(existingSlip.deductions) : "");
  // A performance bonus is a per-month discretionary amount, so it doesn't carry forward either.
  const [performanceBonus, setPerformanceBonus] = useState(
    existingSlip ? String(existingSlip.performance_bonus ?? 0) : ""
  );
  // The ticket bonus is also a per-month amount, so it doesn't carry forward.
  const [ticketBonusField, setTicketBonusField] = useState(
    existingSlip ? String(existingSlip.ticket_bonus ?? 0) : ""
  );
  const [note, setNote] = useState(existingSlip?.note ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const leaveDates = useMemo(() => leaveDatesSet(leaveRequests), [leaveRequests]);
  const summary = useMemo(
    () => summarizeMonth(attendance, month, shiftStart, shiftEnd, todayKey, leaveDates, offDays),
    [attendance, month, shiftStart, shiftEnd, todayKey, leaveDates, offDays]
  );

  const basicSalaryNum = Number(basicSalary) || 0;
  // A half shift (worked under 6h) is paid at half, so it costs half a day's
  // deduction on top of any full absent days.
  const suggestedDeduction = autoDeduction(basicSalaryNum, summary.absentDays, summary.halfDays);
  const suggestedBonus = autoBonus(basicSalaryNum, summary.extraDays);
  const perDay = dailyRate(basicSalaryNum);
  const halfDayRate = perDay / 2;
  // Ticket bonus: tickets above the employee's daily target this month, paid at
  // a flat Rs. 20 each (TICKET_BONUS_RATE), the same for every employee.
  const extraTickets = useMemo(
    () =>
      extraTicketsFromDaily(
        tickets
          .filter((t) => t.work_date.slice(0, 7) === month && t.work_date >= TICKET_BONUS_START_DATE)
          .map((t) => t.tickets_solved),
        ticketTarget
      ),
    [tickets, month, ticketTarget]
  );
  // Flat Rs. 20 per extra ticket for every employee, regardless of basic salary.
  const ticketRate = TICKET_BONUS_RATE;
  const suggestedTicketBonus = ticketBonus(extraTickets);
  const netPay =
    basicSalaryNum +
    (Number(allowances) || 0) +
    (Number(performanceBonus) || 0) +
    (Number(ticketBonusField) || 0) -
    (Number(deductions) || 0);
  // The same "Paid working days" the Reports tab shows: present + extra + leave,
  // less half a day for each half shift.
  const paidWorkingDays =
    summary.presentDays + summary.leaveDays + summary.extraDays - summary.halfDays * 0.5;
  // Paid days so far as a share of the month's working days (for the progress bar).
  const workedRatio =
    summary.workingDays > 0
      ? Math.min(100, ((paidWorkingDays - summary.extraDays) / summary.workingDays) * 100)
      : 100;
  // Full basic for the month, less a day's pay (basic ÷ 30) per absent day, plus
  // a day's pay per extra rest-day worked.
  const suggestedNet = Math.round(basicSalaryNum - suggestedDeduction + suggestedBonus);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const save = mode === "hr" ? submitSalarySlipForApproval : upsertSalarySlip;
    startTransition(async () => {
      const res = await save(
        employeeId,
        month,
        basicSalaryNum,
        Number(allowances) || 0,
        Number(performanceBonus) || 0,
        Number(ticketBonusField) || 0,
        Number(deductions) || 0,
        note
      );
      if (res?.error) {
        setError(res.error);
      } else {
        setSaved(true);
        router.refresh();
        onSaved?.();
      }
    });
  }

  return (
    <form onSubmit={onSubmit}>
      {mode === "hr" && existingSlip?.status === "APPROVED" && (
        <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            This slip is already approved. Submitting changes will send it back to the admin for approval.
          </span>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Attendance this month</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          <MiniStat icon={<CalendarCheck className="h-4 w-4" />} label="Working days" value={summary.workingDays} />
          <MiniStat icon={<UserCheck className="h-4 w-4" />} label="Present" value={summary.presentDays} />
          <MiniStat
            icon={<Hourglass className="h-4 w-4" />}
            label="Half shifts"
            value={summary.halfDays}
            accent={summary.halfDays > 0 ? "text-amber-600" : "text-navy"}
          />
          <MiniStat
            icon={<CalendarOff className="h-4 w-4" />}
            label="On leave"
            value={summary.leaveDays}
            accent={summary.leaveDays > 0 ? "text-brand-600" : "text-navy"}
          />
          <MiniStat
            icon={<UserX className="h-4 w-4" />}
            label="Absent"
            value={summary.absentDays}
            accent={summary.absentDays > 0 ? "text-red-600" : "text-navy"}
          />
          <MiniStat
            icon={<TrendingUp className="h-4 w-4" />}
            label="Extra days"
            value={summary.extraDays}
            accent={summary.extraDays > 0 ? "text-emerald-600" : "text-navy"}
          />
          <MiniStat
            icon={<Wallet className="h-4 w-4" />}
            label="Paid working days"
            value={paidWorkingDays}
            accent="text-brand-600"
          />
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all ${summary.absentDays > 0 ? "bg-amber-400" : "bg-emerald-500"}`}
            style={{ width: `${workedRatio}%` }}
          />
        </div>

        {basicSalaryNum > 0 && (
          <div className="mt-3 rounded-lg border border-brand-100 bg-brand-50/70 px-3 py-2.5 text-xs text-brand-700">
            Day rate <span className="font-semibold">{formatCurrency(perDay)}</span> (salary ÷ 30 days). Suggested
            net ≈ <span className="font-semibold">{formatCurrency(suggestedNet)}</span>
            {summary.absentDays > 0 || summary.halfDays > 0 || summary.extraDays > 0 ? (
              <>
                {" "}
                (basic{summary.absentDays > 0 ? ` − ${summary.absentDays} absent` : ""}
                {summary.halfDays > 0 ? ` − ${summary.halfDays} half shift${summary.halfDays === 1 ? "" : "s"}` : ""}
                {summary.extraDays > 0 ? ` + ${summary.extraDays} extra` : ""})
              </>
            ) : null}
          </div>
        )}

        {summary.leaveDays > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-xs text-brand-700">
            <CalendarOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-semibold">
                {summary.leaveDays} approved leave {summary.leaveDays === 1 ? "day" : "days"}
              </span>{" "}
              paid this month — not counted as absent, so not deducted below.
            </span>
          </div>
        )}

        {(summary.absentDays > 0 || summary.halfDays > 0) && basicSalaryNum > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <span>
              Suggested deduction: <span className="font-semibold">{formatCurrency(suggestedDeduction)}</span>{" "}
              (
              {[
                summary.absentDays > 0
                  ? `${summary.absentDays} absent ${summary.absentDays === 1 ? "day" : "days"} × ${formatCurrency(perDay)}/day`
                  : null,
                summary.halfDays > 0
                  ? `${summary.halfDays} half shift${summary.halfDays === 1 ? "" : "s"} × ${formatCurrency(halfDayRate)}/day`
                  : null,
              ]
                .filter(Boolean)
                .join(" + ")}
              )
            </span>
            <button
              type="button"
              onClick={() => setDeductions(String(suggestedDeduction))}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-amber-700 shadow-sm transition hover:bg-amber-100"
            >
              <RefreshCw className="h-3 w-3" /> Use this
            </button>
          </div>
        )}

        {summary.halfDays > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <Hourglass className="h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-semibold">
                {summary.halfDays} half shift{summary.halfDays === 1 ? "" : "s"}
              </span>{" "}
              this month — days worked under {HALF_SHIFT_HOURS}h, each paid at half a day.
            </span>
          </div>
        )}

        {summary.extraDays > 0 && basicSalaryNum > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
            <span>
              Suggested bonus: <span className="font-semibold">{formatCurrency(suggestedBonus)}</span>{" "}
              ({summary.extraDays} extra {summary.extraDays === 1 ? "day" : "days"} × {formatCurrency(perDay)}/day)
            </span>
            <button
              type="button"
              onClick={() => setAllowances(String(suggestedBonus))}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-100"
            >
              <RefreshCw className="h-3 w-3" /> Use this
            </button>
          </div>
        )}

        {extraTickets > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2.5 text-xs text-sky-800">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5 shrink-0" />
              Suggested ticket bonus: <span className="font-semibold">{formatCurrency(suggestedTicketBonus)}</span> (
              {extraTickets} extra {extraTickets === 1 ? "ticket" : "tickets"} over {ticketTarget}/day ×{" "}
              {formatCurrency(ticketRate)}/ticket)
            </span>
            <button
              type="button"
              onClick={() => setTicketBonusField(String(suggestedTicketBonus))}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-sky-700 shadow-sm transition hover:bg-sky-100"
            >
              <RefreshCw className="h-3 w-3" /> Use this
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Basic salary</label>
          <input
            type="number"
            min={0}
            step="1"
            required
            value={basicSalary}
            onChange={(e) => setBasicSalary(e.target.value)}
            className="input w-32"
          />
        </div>
        <div>
          <label className="label">Allowances</label>
          <input
            type="number"
            min={0}
            step="1"
            value={allowances}
            onChange={(e) => setAllowances(e.target.value)}
            className="input w-32"
          />
        </div>
        <div>
          <label className="label">Performance bonus</label>
          <input
            type="number"
            min={0}
            step="1"
            value={performanceBonus}
            onChange={(e) => setPerformanceBonus(e.target.value)}
            className="input w-32"
          />
        </div>
        <div>
          <label className="label">Ticket bonus</label>
          <input
            type="number"
            min={0}
            step="1"
            value={ticketBonusField}
            onChange={(e) => setTicketBonusField(e.target.value)}
            className="input w-32"
          />
        </div>
        <div>
          <label className="label">Deductions</label>
          <input
            type="number"
            min={0}
            step="1"
            value={deductions}
            onChange={(e) => setDeductions(e.target.value)}
            className="input w-32"
          />
        </div>
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : mode === "hr" ? (
            "Submit for approval"
          ) : (
            "Save"
          )}
        </button>
      </div>

      <div className="mt-2">
        <input
          type="text"
          placeholder="Note (optional) — e.g. reason for a deduction or bonus"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="input"
        />
      </div>

      <div className="mt-3 flex items-center justify-between rounded-lg bg-emerald-50 px-4 py-2.5">
        <span className="text-sm font-medium text-emerald-700">Net pay</span>
        <span className="text-lg font-bold text-emerald-700">{formatCurrency(netPay)}</span>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {saved && !error && (
        <p className="mt-2 text-xs text-emerald-600">
          {mode === "hr" ? "Submitted for approval." : "Saved."}
        </p>
      )}
    </form>
  );
}

function MiniStat({
  icon,
  label,
  value,
  accent = "text-navy",
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  accent?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500">
        {icon}
      </span>
      <div className="min-w-0">
        <div className={`truncate text-sm font-bold ${accent}`}>{value}</div>
        <div className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      </div>
    </div>
  );
}
