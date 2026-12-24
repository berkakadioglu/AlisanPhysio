"use client";

/**
 * Signing out on a client's phone: what still waits is sent first (a moment at
 * most), then their workouts leave this phone. What could not be sent stays in
 * their own waiting list, and so does what was ticked in an unfinished workout.
 * A sign-out that fails changes nothing on the phone.
 */
import { useTransition, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { signOut } from "@/app/dashboard/actions";
import { useToast } from "@/app/toast";
import { t, type Lang } from "@/lib/i18n";
import { closeForgotten } from "@/lib/workout-keep";
import { recordWorkout, sendRecords } from "./outbox";
import { recordId } from "./record-id";
import { forgetWorkouts, readStoredWorkouts, writeCopies } from "./workout-storage";

const WAIT_MS = 4000;

export default function SignOutForm({
  lang,
  client,
  forget,
  next,
  className,
  buttonClassName,
  children,
}: {
  lang: Lang;
  /** Null for staff: nothing of theirs is sent. */
  client: string | null;
  /** The client's programs whose workouts the server has; empty while it has no place for them. */
  forget: readonly string[];
  next?: string;
  className?: string;
  buttonClassName: string;
  children: ReactNode;
}) {
  const toast = useToast();
  const [leaving, start] = useTransition();

  return (
    <form
      className={className}
      action={(form) =>
        start(async () => {
          if (client) await Promise.race([sendRecords(client), new Promise((done) => window.setTimeout(done, WAIT_MS))]);
          try {
            await signOut(form);
          } catch (error) {
            try {
              // The way to the next page arrives as an error of Next's own: signed out.
              unstable_rethrow(error);
            } catch (redirect) {
              for (const program of client ? forget : []) {
                const { closed } = closeForgotten(readStoredWorkouts(program), Date.now(), recordId, true);
                for (const entry of closed) recordWorkout(client!, program, entry, true);
              }
              forgetWorkouts(forget, client);
              if (client) writeCopies(client, null);
              throw redirect;
            }
            toast.error(t(lang, "account.failed"));
          }
        })
      }
    >
      {next && <input type="hidden" name="next" value={next} />}
      <button type="submit" disabled={leaving} aria-busy={leaving || undefined} className={`${buttonClassName} disabled:opacity-60`}>
        {children}
      </button>
    </form>
  );
}
