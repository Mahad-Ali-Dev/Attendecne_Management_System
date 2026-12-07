import { redirect } from "next/navigation";

// HR's main job is salary preparation (the other tabs are read-only look-ups to
// support it), so the section root just lands on Salary.
export default function HRHome() {
  redirect("/hr/salary");
}
