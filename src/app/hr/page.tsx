import { redirect } from "next/navigation";

// HR's only area is salary preparation, so the section root just lands there.
export default function HRHome() {
  redirect("/hr/salary");
}
