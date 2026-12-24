/**
 * What the public site says of a client's program once this phone was read:
 * the unfinished workout the server knows, next to what this phone keeps. The
 * phone may be ahead of the account (it was offline), or have finished it
 * already. Only reads.
 */
import type { Lang } from "@/lib/i18n";
import { overIn } from "@/lib/outbox";
import { programWords, runningFrom, runningNow, type SiteProgram, type SiteProgramWords } from "@/lib/site-program";
import { readOutbox, readStoredWorkouts, readWorkoutLog } from "./workout-storage";

export function wordsOnPhone(lang: Lang, client: string, program: SiteProgram, now: number): SiteProgramWords {
  const programs = Object.keys(program.days);
  const here = programs.flatMap((id) => readStoredWorkouts(id).map((workout) => runningFrom(id, workout, now)));
  const finished = new Set([...programs.flatMap((id) => readWorkoutLog(id).map((entry) => entry.id ?? "")), ...overIn(readOutbox(client) ?? [])]);
  return programWords(lang, { ...program, running: runningNow([program.running, ...here], finished, program.days) }, now);
}
