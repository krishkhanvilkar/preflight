import { cacheLife } from "next/cache";
import { storedStatuses } from "./stored.ts";

/** Each stored guide's status. Stale depends on today's date, so this is cached for a day, not fixed at build. */
export async function guideStatuses() {
  "use cache";
  cacheLife("days");
  return storedStatuses();
}
