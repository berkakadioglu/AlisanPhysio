"use client";

/** Fields for a client's account: the username (suggested, checked) and a ready password. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/app/i18n-provider";
import { checkUsername, newReadyPassword } from "@/app/admin/actions";
import type { UsernameCheck } from "@/lib/client-username";
import { isUsername, usernameFromName } from "@/lib/username";

export const ACCOUNT_INPUT =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base text-foreground shadow-sm outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/15";

export function AccountField({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {children(id)}
      {hint && <div className="text-[13px] leading-normal text-muted-foreground">{hint}</div>}
    </div>
  );
}

/**
 * Follows what is typed: "Berka K" becomes berka-k. `suggested` is true while
 * the username still follows the name; then a taken one is replaced by the
 * next free one, otherwise that one is offered.
 */
export function UsernameField({
  value,
  onChange,
  suggested = false,
  clientId,
  warning,
}: {
  value: string;
  onChange: (value: string, byHand: boolean) => void;
  suggested?: boolean;
  clientId?: string;
  /** Said under the field (links that were sent stop working). */
  warning?: string;
}) {
  const { t } = useI18n();
  const [answer, setAnswer] = useState<{ value: string; check: UsernameCheck } | null>(null);
  const latest = useRef({ onChange, suggested });
  useEffect(() => {
    latest.current = { onChange, suggested };
  });

  useEffect(() => {
    if (!isUsername(value)) return;
    let current = true;
    const timer = setTimeout(async () => {
      const check = await checkUsername({ username: value, clientId }).catch(() => null);
      if (!current || !check) return;
      setAnswer({ value, check });
      if (check.state === "taken" && latest.current.suggested) latest.current.onChange(check.suggestion, false);
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [value, clientId]);

  const check = answer?.value === value ? answer.check : null;
  return (
    <AccountField
      label={t("account.username")}
      hint={
        <>
          {value !== "" && !isUsername(value) ? (
            <span role="status" className="text-danger">{t("err.usernameInvalid")}</span>
          ) : check?.state === "taken" ? (
            <span role="status" className="text-danger">
              {t("err.usernameTaken")}{" "}
              <button
                type="button"
                onClick={() => onChange(check.suggestion, true)}
                className="min-h-11 font-semibold text-brand underline underline-offset-2"
              >
                {t("account.useSuggestion", { username: check.suggestion })}
              </button>
            </span>
          ) : (
            <span className="[overflow-wrap:anywhere]">trainwithalisan.com/{value || "..."}</span>
          )}
          {warning && <span className="mt-1.5 block font-medium text-warning">{warning}</span>}
        </>
      }
    >
      {(id) => (
        <input
          id={id}
          type="text"
          required
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          name="client-account-name"
          value={value}
          onChange={(event) => {
            // A space or a Turkish letter becomes what it will be; a hyphen at the end may still get a neighbour.
            const typed = event.target.value;
            onChange(usernameFromName(typed) + (/[a-z0-9][\s_-]$/i.test(typed) ? "-" : ""), true);
          }}
          className={ACCOUNT_INPUT}
        />
      )}
    </AccountField>
  );
}

/** A ready password is there from the start; another one, or an own one, is fine too. */
export function PasswordField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const { t } = useI18n();
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    newReadyPassword().then((password) => latest.current(password)).catch(() => {});
  }, []);
  return (
    <AccountField label={label} hint={t("account.passwordHint")}>
      {(id) => (
        <div className="flex gap-2">
          <input
            id={id}
            type="text"
            required
            minLength={8}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            name="client-ready-password"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className={ACCOUNT_INPUT}
          />
          <button
            type="button"
            onClick={() => newReadyPassword().then(onChange).catch(() => {})}
            className="min-h-11 flex-none rounded-xl border border-border px-3.5 text-sm font-semibold text-foreground transition hover:border-brand/40"
          >
            {t("account.another")}
          </button>
        </div>
      )}
    </AccountField>
  );
}

export function AccountError({ children }: { children: string }) {
  return (
    <p role="alert" className="rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger">
      {children}
    </p>
  );
}
