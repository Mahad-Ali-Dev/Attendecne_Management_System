import { isActiveInMonth } from "@/lib/format";
import type { Profile } from "@/lib/types";

/**
 * Who is listed on an attendance, productivity, report, salary or ticket roster
 * for a given day or month. One place decides it so every tab agrees:
 *
 *  - Role: admins and HR never check in or run the tracker, so the queries that
 *    build these rosters leave them out (HR still appears on the admin Salary
 *    tab, where their own pay is set).
 *  - Disabled: a daily page lists someone up to and including the day they were
 *    disabled and not after. A monthly page keeps them for the month they were
 *    disabled in and every earlier one — so a past report never changes once
 *    someone leaves — and drops them from later months.
 *  - Joined: nobody is listed for a period before they joined. The one exception
 *    is a period they have records in (`hasRecord`): people often register a few
 *    days after they actually start and an admin backfills those days, so a real
 *    record is proof they were working and is never hidden.
 */
type RosterPerson = Pick<Profile, "created_at" | "disabled_at">;

/**
 * The Pakistan calendar day a profile was created on — the "Joined" date the
 * employee pages show. An unreadable timestamp counts as "always been here" so
 * it can never hide anyone.
 */
export function joinedDateKey(createdAt: string): string {
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return "0000-00-00";
  return new Date(t + 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Whether someone is on the roster for one day ("YYYY-MM-DD") — the daily
 * attendance and productivity pages and the team lead's "Today" view.
 * `hasRecord`: they have attendance / tracking data on that day.
 */
export function isOnRosterOnDate(person: RosterPerson, dateKey: string, hasRecord = false): boolean {
  if (person.disabled_at && dateKey > person.disabled_at) return false;
  return hasRecord || joinedDateKey(person.created_at) <= dateKey;
}

/**
 * Whether someone is on the roster for a month ("YYYY-MM") — reports, salary,
 * tickets and the team lead's month view. `hasRecord`: they have attendance,
 * tracking, tickets or a salary slip in that month.
 */
export function isOnRosterInMonth(person: RosterPerson, monthKey: string, hasRecord = false): boolean {
  if (!isActiveInMonth(person.disabled_at, monthKey)) return false;
  return hasRecord || joinedDateKey(person.created_at).slice(0, 7) <= monthKey;
}

/** The ids that appear in any of the given record lists — "who has data in this period". */
export function userIdsWithRecords(...lists: { user_id: string }[][]): Set<string> {
  const ids = new Set<string>();
  for (const list of lists) for (const record of list) ids.add(record.user_id);
  return ids;
}
