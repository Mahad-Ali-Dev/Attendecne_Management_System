"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateEmployeeTicketTarget } from "../actions";
import { Ticket, Loader2 } from "lucide-react";

/**
 * Admin control for a support agent's daily ticket target. Tickets solved above
 * it on a day are "extra" and earn the ticket bonus. 90 is the standard.
 */
export function TicketTargetEditForm({ employeeId, initialTarget }: { employeeId: string; initialTarget: number }) {
  const router = useRouter();
  const [target, setTarget] = useState(String(initialTarget));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const n = Number(target);
  const valid = target.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= 1000;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (!valid) {
      setError("Enter a whole number of tickets between 1 and 1000.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await updateEmployeeTicketTarget(employeeId, n);
      if (res?.error) setError(res.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 border-t border-slate-50 pt-4">
      <label className="label flex items-center gap-1.5">
        <Ticket className="h-3.5 w-3.5" /> Daily ticket target
      </label>
      <p className="mb-2 text-xs text-slate-400">
        Tickets this agent is expected to solve each day. Anything above it counts as extra and earns the ticket
        bonus — 90 is the standard.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          min={1}
          max={1000}
          step={1}
          inputMode="numeric"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setSaved(false);
            setError(null);
          }}
          className="input w-28"
        />
        <span className="shrink-0 text-xs text-slate-400">tickets / day</span>
        <button type="submit" disabled={pending} className="btn-ghost shrink-0">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
        </button>
      </div>
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
      {saved && !error && <p className="mt-1.5 text-xs text-emerald-600">Saved.</p>}
    </form>
  );
}
