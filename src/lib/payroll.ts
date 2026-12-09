import { hoursDecimal, shiftLengthHours } from "./format";
import { buildMonthDayHours, type DayHours } from "./hours";
import type { Attendance, LeaveRequest } from "./types";

export interface MonthAttendanceSummary {
  /** Non-rest days in the month so far — basic pay is spread evenly across these. */
  workingDays: number;
  /** Approved leave on working days — paid, so never deducted. */
  leaveDays: number;
  /** Working days the employee attended (checked in). */
  presentDays: number;
  /**
   * Of the present days, how many were "half shifts" — checked in AND out but
   * worked under HALF_SHIFT_HOURS. A subset of presentDays; each one is paid at
   * half a day (see autoDeduction), so it also costs half a day's deduction.
   */
  halfDays: number;
  /** Working days missed (not attended, not on leave) — these drive the deduction. */
  absentDays: number;
  /** Rest days the employee worked anyway — these drive the bonus. */
  extraDays: number;
  expectedHours: number;
  actualHours: number;
  hoursShort: number;
  /** Hours worked beyond expectedHours — the mirror of hoursShort, never both positive at once. */
  hoursExtra: number;
}

/**
 * A day worked under this many hours is a "half shift": the employee checked
 * in and out, but was present for less than half a normal day, so that day is
 * paid at half.
 */
export const HALF_SHIFT_HOURS = 6;

/**
 * Whether a day's check-in/out span less than HALF_SHIFT_HOURS — i.e. a half
 * shift. Needs BOTH punches: a day with no check-out yet (hours = 0) is still
 * in progress, not a half shift, so it isn't penalised here.
 */
export function isHalfShift(checkIn: string | null, checkOut: string | null): boolean {
  const hours = hoursDecimal(checkIn, checkOut);
  return hours > 0 && hours < HALF_SHIFT_HOURS;
}

/** Expands approved leave requests into a set of "YYYY-MM-DD" dates they cover. */
export function leaveDatesSet(leaveRequests: LeaveRequest[]): Set<string> {
  const dates = new Set<string>();
  for (const lr of leaveRequests) {
    if (lr.status !== "APPROVED") continue;
    // Partial approval: only the admin-approved dates are paid leave; the other
    // days in the range are not excused (they fall through to absent).
    if (lr.approved_dates && lr.approved_dates.length > 0) {
      for (const d of lr.approved_dates) dates.add(d.slice(0, 10));
      continue;
    }
    for (let t = Date.parse(`${lr.start_date}T00:00:00Z`); t <= Date.parse(`${lr.end_date}T00:00:00Z`); t += 86_400_000) {
      dates.add(new Date(t).toISOString().slice(0, 10));
    }
  }
  return dates;
}

/**
 * One employee's month, classified day-by-day through the SAME
 * `buildMonthDayHours` the Reports tab and the employee detail page use — so
 * the salary editor's attendance figures always agree with the employee's own
 * report, down to every count. In particular, like the report:
 *  - `workingDays` is the whole month's working days (the monthly target), not
 *    just the days elapsed so far.
 *  - `absentDays` excludes today — someone may simply not have checked in yet —
 *    and counts only past working days genuinely missed.
 *  - approved leave (including leave still to come this month) is excused.
 *
 * A rest day (the employee's weekly off day) never adds to `workingDays`, but if
 * they worked it anyway it counts as an extra day and its hours are credited.
 */
export function summarizeMonth(
  attendance: Attendance[],
  monthKey: string,
  shiftStart: string,
  shiftEnd: string,
  todayKey: string,
  leaveDates: Set<string> = new Set(),
  offDays: number[] = [0, 6]
): MonthAttendanceSummary {
  const shiftHours = shiftLengthHours(shiftStart, shiftEnd);
  const days = buildMonthDayHours(attendance, monthKey, shiftHours, todayKey, leaveDates, offDays);

  const attended = (d: DayHours) => d.status === "MET" || d.status === "PARTIAL";
  const workingDays = days.filter((d) => !d.isRestDay).length;
  const leaveDays = days.filter((d) => !d.isRestDay && leaveDates.has(d.date)).length;
  const presentDays = days.filter((d) => !d.isRestDay && attended(d)).length;
  // A present working day worked under 6h (both punches, so not in progress) is
  // a half shift — paid at half a day.
  const halfDays = days.filter(
    (d) => !d.isRestDay && attended(d) && !d.inProgress && d.hours > 0 && d.hours < HALF_SHIFT_HOURS
  ).length;
  // Today doesn't count as absent: they may simply not have arrived yet.
  const absentDays = days.filter((d) => d.status === "ABSENT" && d.date !== todayKey).length;
  const extraDays = days.filter((d) => d.isRestDay && attended(d)).length;
  const actualHours = days.reduce((sum, d) => sum + d.hours, 0);

  const expectedHours = (workingDays - leaveDays) * shiftHours;
  const hoursShort = Math.max(0, expectedHours - actualHours);
  const hoursExtra = Math.max(0, actualHours - expectedHours);
  return { workingDays, leaveDays, presentDays, halfDays, absentDays, extraDays, expectedHours, actualHours, hoursShort, hoursExtra };
}

/**
 * Company payroll convention: a month's basic salary is always divided by a
 * flat 30 days to get the day rate, regardless of how many working days the
 * month actually has. So a full month pays the full basic, and each absent day
 * costs basic / 30 (not basic / working-days).
 */
export const PAYROLL_DAYS_PER_MONTH = 30;

/** A single day's pay: basic salary divided by the flat 30-day month. */
export function dailyRate(basicSalary: number): number {
  return basicSalary / PAYROLL_DAYS_PER_MONTH;
}

/**
 * Deducts a day's pay (basic / 30) for each working day the employee missed,
 * plus HALF a day's pay for each half shift (a day worked under
 * HALF_SHIFT_HOURS, paid at half). Approved leave is paid and never counted.
 */
export function autoDeduction(basicSalary: number, absentDays: number, halfDays = 0): number {
  const daysLost = Math.max(0, absentDays) + Math.max(0, halfDays) * 0.5;
  if (daysLost <= 0) return 0;
  return Math.round(daysLost * dailyRate(basicSalary));
}

/**
 * Bonus of a day's pay (basic / 30) for each rest day worked — the mirror of
 * autoDeduction, using the same per-day rate.
 */
export function autoBonus(basicSalary: number, extraDays: number): number {
  if (extraDays <= 0) return 0;
  return Math.round(extraDays * dailyRate(basicSalary));
}

// Support-ticket bonus. Each agent has a daily ticket target (admin-set per
// employee, default TICKET_DAILY_TARGET). Tickets solved above the target on a
// day are "extra", and every extra ticket is worth a flat TICKET_BONUS_RATE
// rupees — the same rate for every employee, independent of their salary.
export const TICKET_DAILY_TARGET = 90;
/** Flat payout per extra ticket (solved above the daily target), in rupees. */
export const TICKET_BONUS_RATE = 20;
// The ticket bonus started on this date, so extra tickets are only counted from
// here. November therefore counts from 23 Nov onward (not the 1st); every later
// month is fully after this date, so the whole month counts.
export const TICKET_BONUS_START_DATE = "2026-11-23";

/** Tickets solved above the daily target, summed across the given daily counts. */
export function extraTicketsFromDaily(dailyCounts: number[], target: number = TICKET_DAILY_TARGET): number {
  return dailyCounts.reduce((sum, c) => sum + Math.max(0, c - target), 0);
}

/** Ticket bonus: a flat TICKET_BONUS_RATE (Rs. 20) per extra ticket solved above the target. */
export function ticketBonus(extraTickets: number): number {
  if (extraTickets <= 0) return 0;
  return Math.round(extraTickets * TICKET_BONUS_RATE);
}

/** What a slip pays out: basic + allowances + bonuses − deductions. */
export function netPay(slip: {
  basic_salary: number;
  allowances: number;
  performance_bonus?: number | null;
  ticket_bonus?: number | null;
  deductions: number;
}): number {
  return slip.basic_salary + slip.allowances + (slip.performance_bonus ?? 0) + (slip.ticket_bonus ?? 0) - slip.deductions;
}
