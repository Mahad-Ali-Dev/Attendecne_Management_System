import Link from "next/link";
import { requireHR } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/server";
import { Avatar } from "@/components/Avatar";
import { formatDate } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { IdCard, Phone, ChevronRight } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * HR's read-only employee directory: HR looks employees up here and opens one to
 * review their month before preparing salary. Nothing on this page changes data.
 *
 * HR isn't an admin, so it has no RLS access to profiles; the read goes through
 * the service-role client after requireHR() has verified the role. Admin and HR
 * accounts are left out — HR only reviews employees.
 */
export default async function HREmployeesPage() {
  await requireHR();
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .neq("role", "ADMIN")
    .neq("role", "HR")
    .order("full_name");

  // Disabled employees stay listed (HR may still need their records) but are
  // dimmed and sorted to the end; within each group, A–Z case-insensitive.
  const employees = ((data ?? []) as Profile[]).slice().sort(
    (a, b) =>
      Number(!!a.disabled_at) - Number(!!b.disabled_at) ||
      a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" })
  );
  const disabledCount = employees.filter((e) => e.disabled_at).length;
  const activeCount = employees.length - disabledCount;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Employees</h1>
        <p className="mt-1 text-sm text-slate-500">
          {activeCount} active {activeCount === 1 ? "member" : "members"}
          {disabledCount > 0 ? ` · ${disabledCount} disabled` : ""}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {employees.map((emp) => (
          <Link
            key={emp.id}
            href={`/hr/employees/${emp.id}`}
            className={`card group min-w-0 p-5 transition hover:shadow-soft${emp.disabled_at ? " opacity-60" : ""}`}
          >
            <div className="flex items-center gap-3">
              <Avatar name={emp.full_name} src={emp.avatar_url} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-navy">{emp.full_name}</span>
                  {emp.role === "TEAM_LEAD" && <span className="badge bg-violet-50 text-violet-700">Lead</span>}
                  {emp.disabled_at && <span className="badge bg-amber-50 text-amber-700">Disabled</span>}
                </div>
                <div className="truncate text-sm text-slate-400">
                  {emp.position || "Employee"}
                  {emp.department ? ` · ${emp.department}` : ""}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-brand-500" />
            </div>
            <div className="mt-4 space-y-2 border-t border-slate-50 pt-4 text-sm text-slate-500">
              <div className="flex items-center gap-2">
                <IdCard className="h-4 w-4 shrink-0 text-slate-300" /> {emp.cnic || "—"}
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-slate-300" /> {emp.phone || "—"}
              </div>
              <div className="text-xs text-slate-400">Joined {formatDate(emp.created_at)}</div>
            </div>
          </Link>
        ))}
      </div>

      {employees.length === 0 && (
        <div className="card px-6 py-12 text-center text-sm text-slate-400">No employees have registered yet.</div>
      )}
    </div>
  );
}
