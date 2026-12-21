"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Measurement } from "@/lib/types";
import { bmiCategory, computeBmi, type BmiCategory } from "@/lib/bmi";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import MeasurementChart from "./measurement-chart";
import { addMeasurement, deleteMeasurement, saveHeight } from "./actions";

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground shadow-sm outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/15";
const cardClass = "rounded-2xl border border-border bg-surface/60 p-6 shadow-soft sm:p-7";
const primaryBtn =
  "rounded-xl bg-brand-solid px-4 py-2.5 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover disabled:cursor-not-allowed disabled:opacity-60";
const errorClass =
  "rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger";

function localToday(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function bmiOf(weightKg: number, heightCm: number): number {
  const h = heightCm / 100;
  return weightKg / (h * h);
}

/** The height the BMI needs. */
function HeightField({ heightCm }: { heightCm: number | null }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [height, setHeight] = useState(heightCm != null ? String(heightCm) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await saveHeight({ height });
      if (res.ok) {
        toast(t("toast.heightSaved"));
        router.refresh();
      } else {
        setError(res.error);
      }
    } catch {
      setError(t("account.failed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5">
      <label htmlFor="pf-height" className="block text-xs font-medium text-muted-foreground">
        {t("profile.height")}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id="pf-height"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="50"
          max="260"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
          className={`${inputClass} max-w-32`}
          placeholder="170"
        />
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? t("common.saving") : t("common.save")}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-subtle-foreground">{t("profile.heightHint")}</p>
      {error && (
        <p role="alert" className={`${errorClass} mt-3`}>
          {error}
        </p>
      )}
    </form>
  );
}

export function ProgressMeasurements({
  measurements,
  heightCm,
  readOnly,
}: {
  measurements: Measurement[];
  heightCm: number | null;
  readOnly: boolean;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();

  const [metric, setMetric] = useState<"weight" | "bmi">("weight");
  const hasHeight = heightCm != null && heightCm > 0;

  // Add-measurement form state
  const [date, setDate] = useState(localToday());
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const [hip, setHip] = useState("");
  const [arm, setArm] = useState("");
  const [chest, setChest] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    // Weight is the only required field; circumferences may be left blank.
    if (weight.trim() === "") {
      setError(t("err.weightRequired"));
      return;
    }
    setPending(true);
    const res = await addMeasurement({
      measuredOn: date,
      weight,
      waist,
      hip,
      arm,
      chest,
    });
    if (res.ok) {
      toast(t("toast.measurementAdded"));
      setWeight("");
      setWaist("");
      setHip("");
      setArm("");
      setChest("");
      router.refresh();
    } else {
      setError(res.error);
    }
    setPending(false);
  }

  async function remove(id: string) {
    if (!window.confirm(t("profile.confirmDeleteMeasurement"))) return;
    setDeletingId(id);
    try {
      const res = await deleteMeasurement({ id });
      if (res.ok) {
        toast(t("toast.measurementDeleted"));
        router.refresh();
      } else {
        toast.error(res.error);
      }
    } catch {
      // Network failure or an expired session: never fail silently.
      toast.error(t("err.measurementDelete"));
    } finally {
      setDeletingId(null);
    }
  }

  // Chart points: chronological, weighted rows only.
  const chartPoints = [...measurements]
    .filter((m) => m.weight_kg != null)
    .sort((a, b) => a.measured_on.localeCompare(b.measured_on))
    .map((m) => ({
      date: m.measured_on,
      value:
        metric === "bmi" && hasHeight
          ? bmiOf(m.weight_kg as number, heightCm as number)
          : (m.weight_kg as number),
    }));

  const fmtDate = (iso: string) => {
    const [yy, mm, dd] = iso.split("-").map(Number);
    return new Date(Date.UTC(yy, mm - 1, dd)).toLocaleDateString(
      lang === "tr" ? "tr-TR" : "en-US",
      { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" },
    );
  };
  const num = (v: number | null) =>
    v == null
      ? "—"
      : new Intl.NumberFormat(lang === "tr" ? "tr-TR" : "en-US", {
          maximumFractionDigits: 1,
        }).format(v);

  const numField = (
    id: string,
    label: string,
    value: string,
    setter: (v: string) => void,
    placeholder: string,
    mark?: "required" | "optional",
  ) => (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-medium text-muted-foreground"
      >
        <span>{label}</span>
        {mark === "optional" && (
          <span className="font-normal text-subtle-foreground">
            ({t("profile.optional")})
          </span>
        )}
        {mark === "required" && (
          <span className="font-semibold text-brand" aria-hidden>
            *
          </span>
        )}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step="0.1"
        min="0"
        value={value}
        onChange={(e) => setter(e.target.value)}
        className={inputClass}
        placeholder={placeholder}
      />
    </div>
  );

  const chartUnit = metric === "bmi" ? t("profile.chartBmi") : t("profile.chartKg");

  // Most-recent-BMI status (measurements arrive newest-first).
  const latestWeighted = measurements.find((m) => m.weight_kg != null);
  const latestBmi = hasHeight
    ? computeBmi(latestWeighted?.weight_kg ?? null, heightCm)
    : null;
  const latestCategory: BmiCategory | null =
    latestBmi != null ? bmiCategory(latestBmi) : null;

  return (
    <section className={cardClass}>
      <h2 className="font-display text-xl font-bold text-foreground">
        {t("profile.measurementsHeading")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("profile.measurementsSub")}
      </p>

      {!readOnly && <HeightField heightCm={heightCm} />}

      {/* Add form (client only) */}
      {!readOnly && (
        <form
          onSubmit={submit}
          className="mt-5 rounded-xl border border-border bg-background/60 p-4"
        >
          <p className="mb-3 text-sm font-semibold text-foreground">
            {t("profile.addMeasurement")}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="col-span-2 space-y-1.5 sm:col-span-1">
              <label
                htmlFor="pf-date"
                className="block text-xs font-medium text-muted-foreground"
              >
                {t("profile.date")}
              </label>
              <input
                id="pf-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
            {numField("pf-weight", t("profile.weight"), weight, setWeight, "72", "required")}
            {numField("pf-waist", t("profile.waist"), waist, setWaist, "80", "optional")}
            {numField("pf-hip", t("profile.hip"), hip, setHip, "95", "optional")}
            {numField("pf-arm", t("profile.arm"), arm, setArm, "32", "optional")}
            {numField("pf-chest", t("profile.chest"), chest, setChest, "98", "optional")}
          </div>

          {error && (
            <p role="alert" className={`${errorClass} mt-3`}>
              {error}
            </p>
          )}

          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={pending} className={primaryBtn}>
              {pending ? t("common.saving") : t("common.save")}
            </button>
          </div>
        </form>
      )}

      {/* BMI classification of the most recent measurement (WHO categories) */}
      {latestBmi != null && latestCategory && (
        <div className="mt-6">
          <BmiStatus bmi={latestBmi} category={latestCategory} />
        </div>
      )}

      {/* Chart */}
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1">
            <MetricTab
              active={metric === "weight"}
              onClick={() => setMetric("weight")}
              label={t("profile.chartWeight")}
            />
            <MetricTab
              active={metric === "bmi"}
              disabled={!hasHeight}
              onClick={() => hasHeight && setMetric("bmi")}
              label={t("profile.chartBmi")}
            />
          </div>
        </div>

        {metric === "bmi" && !hasHeight ? (
          <EmptyChart
            text={readOnly ? t("profile.bmiNeedsHeightReadonly") : t("profile.bmiNeedsHeight")}
          />
        ) : chartPoints.length > 0 ? (
          <MeasurementChart points={chartPoints} unit={chartUnit} lang={lang} />
        ) : (
          <EmptyChart
            text={readOnly ? t("profile.chartEmptyReadonly") : t("profile.chartEmpty")}
          />
        )}
      </div>

      {/* Responsive history: stacked records on phones, table on wider screens. */}
      <div className="mt-6">
        {measurements.length > 0 ? (
          <>
            <div className="space-y-2 sm:hidden">
              {measurements.map((m) => (
                <dl
                  key={m.id}
                  className="grid min-w-0 grid-cols-2 gap-3 rounded-xl bg-background/70 p-3.5 text-sm"
                >
                  <div className="col-span-2 flex min-w-0 items-start justify-between gap-3 border-b border-border pb-2">
                    <div className="min-w-0">
                      <dt className="break-words font-semibold text-foreground">
                        {fmtDate(m.measured_on)}
                      </dt>
                      <dd className="mt-0.5 font-bold tabular-nums text-brand">
                        {num(m.weight_kg)} {t("profile.chartKg")}
                      </dd>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => remove(m.id)}
                        disabled={deletingId === m.id}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium text-danger transition hover:bg-danger-tint disabled:opacity-50"
                      >
                        {t("common.delete")}
                      </button>
                    )}
                  </div>
                  {(
                    [
                      [t("profile.colWaist"), m.waist_cm],
                      [t("profile.colHip"), m.hip_cm],
                      [t("profile.colArm"), m.arm_cm],
                      [t("profile.colChest"), m.chest_cm],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="break-words text-xs text-muted-foreground">
                        {label}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                        {num(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <th className="py-2.5 pr-3">{t("profile.date")}</th>
                    <th className="py-2.5 pr-3 text-right">{t("profile.colWeight")}</th>
                    <th className="py-2.5 pr-3 text-right">{t("profile.colWaist")}</th>
                    <th className="py-2.5 pr-3 text-right">{t("profile.colHip")}</th>
                    <th className="py-2.5 pr-3 text-right">{t("profile.colArm")}</th>
                    <th className="py-2.5 pr-3 text-right">{t("profile.colChest")}</th>
                    {!readOnly && <th className="py-2.5" aria-hidden />}
                  </tr>
                </thead>
                <tbody>
                  {measurements.map((m) => (
                    <tr key={m.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3 font-medium text-foreground">
                        {fmtDate(m.measured_on)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-foreground">
                        {num(m.weight_kg)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                        {num(m.waist_cm)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                        {num(m.hip_cm)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                        {num(m.arm_cm)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                        {num(m.chest_cm)}
                      </td>
                      {!readOnly && (
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => remove(m.id)}
                            disabled={deletingId === m.id}
                            className="rounded-lg px-2.5 py-1 text-xs font-medium text-danger transition hover:bg-danger-tint disabled:opacity-50"
                          >
                            {t("common.delete")}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-border bg-surface/50 px-5 py-8 text-center text-sm text-subtle-foreground">
            {readOnly
              ? t("profile.noMeasurementsReadonly")
              : t("profile.noMeasurements")}
          </p>
        )}
      </div>
    </section>
  );
}

function MetricTab({
  active,
  disabled,
  onClick,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
        active
          ? "bg-brand-solid text-brand-solid-fg shadow-sm"
          : disabled
            ? "cursor-not-allowed text-subtle-foreground/60"
            : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border bg-surface/50 px-5 text-center text-sm text-subtle-foreground">
      {text}
    </div>
  );
}

function BmiStatus({
  bmi,
  category,
}: {
  bmi: number;
  category: BmiCategory;
}) {
  const { t, lang } = useI18n();
  const value = new Intl.NumberFormat(lang === "tr" ? "tr-TR" : "en-US", {
    maximumFractionDigits: 1,
  }).format(bmi);
  return (
    <div className="rounded-xl border border-[var(--bmi-reference-border)] bg-[var(--bmi-reference-bg)] px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="rounded-full bg-[var(--bmi-reference-fg)] px-2 py-0.5 text-xs font-bold text-[var(--bmi-reference-bg)]">
          {t(`bmi.${category}`)}
        </span>
        <span className="text-sm font-semibold tabular-nums text-[var(--bmi-reference-fg)]">
          {t("bmi.value", { value })}
        </span>
        <span className="text-xs text-subtle-foreground">· {t("bmi.basedOn")}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-[var(--bmi-reference-fg)]">
        {t("bmi.context")}
      </p>
    </div>
  );
}
