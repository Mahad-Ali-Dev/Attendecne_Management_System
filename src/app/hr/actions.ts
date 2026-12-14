"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireHR } from "@/lib/data";

/**
 * HR prepares an employee's salary slip for a month ("YYYY-MM") and submits it
 * for admin approval. Saves the slip as PENDING (not final, not yet visible to
 * the employee) with submitted_by set to the HR user. An admin reviews it on the
 * admin Salary page and approves it, which flips it to APPROVED / final.
 *
 * HR can revise a slip only while it's not yet approved (pending, or not created
 * yet). Once an admin approves it, the slip is final and has been sent to the
 * employee, so it's locked — HR can no longer edit it (an admin corrects an
 * approved slip by deleting and re-adding it). Upserts on (user_id, month) so
 * re-submitting the same month corrects the pending slip rather than creating a
 * duplicate. HR has no RLS access to salary_slips, so this runs on the
 * service-role client after requireHR().
 */
export async function submitSalarySlipForApproval(
  employeeId: string,
  month: string,
  basicSalary: number,
  allowances: number,
  performanceBonus: number,
  ticketBonus: number,
  deductions: number,
  note: string
) {
  const hr = await requireHR();
  const admin = createAdminClient();

  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "Pick a month." };
  if ([basicSalary, allowances, performanceBonus, ticketBonus, deductions].some((n) => !Number.isFinite(n) || n < 0)) {
    return { error: "Amounts must be zero or greater." };
  }

  const monthStart = `${month}-01`;

  // An approved slip is final and already sent to the employee — HR can't change
  // it. Ask an admin to delete it first if it genuinely needs correcting.
  const { data: existing } = await admin
    .from("salary_slips")
    .select("status")
    .eq("user_id", employeeId)
    .eq("month", monthStart)
    .maybeSingle();
  if (existing?.status === "APPROVED") {
    return { error: "This slip is already approved and sent to the employee. Ask an admin to remove it first." };
  }

  const { error } = await admin.from("salary_slips").upsert(
    {
      user_id: employeeId,
      month: monthStart,
      basic_salary: basicSalary,
      allowances,
      performance_bonus: performanceBonus,
      ticket_bonus: ticketBonus,
      deductions,
      note: note.trim() || null,
      status: "PENDING",
      submitted_by: hr.id,
      approved_at: null,
    },
    { onConflict: "user_id,month" }
  );

  if (error) return { error: error.message };
  revalidatePath("/hr/salary");
  revalidatePath("/admin/salary");
  return { ok: true };
}
