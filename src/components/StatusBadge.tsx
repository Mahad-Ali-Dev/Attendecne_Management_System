import type { AttendanceStatus } from "@/lib/types";

export type ExtendedStatus = AttendanceStatus | "NOT_IN" | "ON_LEAVE" | "REST_DAY";

const MAP: Record<ExtendedStatus, { label: string; cls: string }> = {
  PRESENT: { label: "Present", cls: "bg-emerald-50 text-emerald-700" },
  LATE: { label: "Late", cls: "bg-amber-50 text-amber-700" },
  ABSENT: { label: "Absent", cls: "bg-red-50 text-red-700" },
  NOT_IN: { label: "Not in", cls: "bg-slate-100 text-slate-500" },
  ON_LEAVE: { label: "Leave", cls: "bg-blue-50 text-blue-700" },
  REST_DAY: { label: "Day off", cls: "bg-violet-50 text-violet-700" },
};

export function StatusBadge({
  status,
}: {
  status: ExtendedStatus;
}) {
  const { label, cls } = MAP[status] ?? MAP.NOT_IN;
  return (
    <span className={`badge ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label}
    </span>
  );
}

/**
 * Marks a day the employee worked under HALF_SHIFT_HOURS — shown next to the
 * normal status badge. A half shift is paid at half a day (see payroll).
 */
export function HalfShiftBadge() {
  return (
    <span className="badge bg-amber-50 text-amber-700" title="Worked under 6 hours — paid as half a day">
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      Half shift
    </span>
  );
}
