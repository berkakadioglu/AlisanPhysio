"use client";

/**
 * Body measurements in one sheet: the newest values and what changed, adding
 * new ones, the height the BMI needs, and under it the chart, the BMI and
 * every measurement so far. The staff preview (`readOnly`) only looks.
 */
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { useToast } from "@/app/toast";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import { bmiCategory, computeBmi } from "@/lib/bmi";
import { t, type Lang } from "@/lib/i18n";
import { changeText, latestMeasurements, measuredOn, numberText, type Measure } from "@/lib/measurements";
import type { Measurement } from "@/lib/types";
import MeasurementChart from "./measurement-chart";
import { addMeasurement, deleteMeasurement, saveHeight } from "./actions";

const NAMES: Record<Measure, string> = {
  weight_kg: "profile.colWeight",
  waist_cm: "profile.colWaist",
  hip_cm: "profile.colHip",
  chest_cm: "profile.colChest",
  arm_cm: "profile.colArm",
};
const FIELD = "h-[54px] w-full min-w-0 rounded-[14px] bg-pill px-4 text-[17px] text-foreground outline-none focus:outline-2 focus:outline-brand";
const LABEL = "mb-1.5 block text-[15px] font-semibold text-foreground";
const SMALL = "font-display text-[19px] font-extrabold leading-tight tracking-tight text-foreground";
const TEXT_BUTTON =
  "min-h-11 flex-none rounded-[11px] px-3 text-[15px] font-semibold transition active:opacity-70 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50";

const withUnit = (lang: Lang, key: Measure, value: number): string =>
  `${numberText(lang, value)} ${t(lang, key === "weight_kg" ? "profile.chartKg" : "measure.cm")}`;

export function MeasurementsSheet({
  lang,
  measurements,
  heightCm,
  today,
  readOnly,
  onClose,
}: {
  lang: Lang;
  /** Newest first. */
  measurements: Measurement[];
  heightCm: number | null;
  today: string;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"look" | "add" | "height">("look");
  const back = () => setStep("look");
  const latest = latestMeasurements(measurements);
  const title = step === "add" ? "measure.add" : step === "height" ? "measure.height" : "measure.title";

  return (
    <Sheet
      title={t(lang, title)}
      closeLabel={t(lang, "deck.close")}
      onClose={onClose}
      step={step}
      keepOpen={step !== "look"}
      below={
        step === "look" && latest ? (
          <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">
            {latest.since
              ? t(lang, "measure.since", { date: measuredOn(lang, latest.date, today), before: measuredOn(lang, latest.since, today) })
              : measuredOn(lang, latest.date, today)}
          </p>
        ) : undefined
      }
    >
      {step === "add" ? (
        <AddForm lang={lang} today={today} onDone={back} />
      ) : step === "height" ? (
        <HeightForm lang={lang} heightCm={heightCm} onDone={back} />
      ) : (
        <div data-twa-measurements>
          {latest ? (
            <dl>
              {latest.rows.map(({ key, value, change, on }) => (
                <div key={key} className="flex min-h-[50px] items-baseline gap-2.5 border-t border-border py-3 text-[16.5px] font-semibold text-foreground first:border-t-0">
                  <dt className="flex-1">{t(lang, NAMES[key])}</dt>
                  <dd className="font-display text-[21px] font-extrabold leading-none tabular-nums">{withUnit(lang, key, value)}</dd>
                  <dd className="min-w-[62px] text-right text-[14.5px] font-normal tabular-nums text-muted-foreground">
                    {change !== null ? changeText(lang, change) : on ? measuredOn(lang, on, today) : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[16.5px] leading-snug text-foreground/85">{t(lang, readOnly ? "measure.noneYet" : "measure.none")}</p>
          )}
          {!readOnly && (
            <button type="button" onClick={() => setStep("add")} className={`${SHEET_BUTTON_MAIN} mt-4`}>
              {t(lang, "measure.add")}
            </button>
          )}
          <HeightRow lang={lang} heightCm={heightCm} onChange={readOnly ? null : () => setStep("height")} />
          {measurements.length > 0 && (
            <>
              <OverTime lang={lang} measurements={measurements} heightCm={heightCm} />
              <History lang={lang} measurements={measurements} today={today} readOnly={readOnly} />
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function HeightRow({ lang, heightCm, onChange }: { lang: Lang; heightCm: number | null; onChange: (() => void) | null }) {
  return (
    <div className="mt-3 flex min-h-[54px] items-center gap-2 text-[16.5px] text-foreground">
      {heightCm ? (
        <p className="flex-1">
          {t(lang, "measure.height")} <strong className="font-semibold tabular-nums">{withUnit(lang, "waist_cm", heightCm)}</strong>
        </p>
      ) : (
        <p className="flex-1 leading-snug">{t(lang, onChange ? "measure.addHeight" : "profile.bmiNeedsHeightReadonly")}</p>
      )}
      {onChange && (
        <button type="button" onClick={onChange} className={`${TEXT_BUTTON} -mr-3 text-brand`}>
          {t(lang, heightCm ? "measure.change" : "measure.addHeightButton")}
        </button>
      )}
    </div>
  );
}

/** The weight or the BMI over time, and what the newest BMI means. */
function OverTime({ lang, measurements, heightCm }: { lang: Lang; measurements: Measurement[]; heightCm: number | null }) {
  const [asked, setAsked] = useState<"weight" | "bmi">("weight");
  const metric = heightCm ? asked : "weight";
  const points = measurements
    .flatMap((m) => {
      const value = metric === "bmi" ? computeBmi(m.weight_kg, heightCm) : m.weight_kg;
      return value == null ? [] : [{ date: m.measured_on, value }];
    })
    .reverse();
  const bmi = computeBmi(measurements.find((m) => m.weight_kg != null)?.weight_kg ?? null, heightCm);
  if (points.length === 0) return null;
  const name = t(lang, metric === "bmi" ? "profile.chartBmi" : "profile.chartWeight");
  return (
    <section className="mt-6" aria-labelledby="twa-over-time">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <h3 id="twa-over-time" className={SMALL}>
          {t(lang, "measure.chart")}
        </h3>
        {heightCm ? (
          <div className="flex rounded-[14px] bg-pill">
            {(["weight", "bmi"] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={metric === id}
                onClick={() => setAsked(id)}
                className={`min-h-11 rounded-[14px] px-4 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                  metric === id ? "bg-brand-solid text-brand-solid-fg" : "text-muted-foreground"
                }`}
              >
                {t(lang, id === "bmi" ? "profile.chartBmi" : "profile.chartWeight")}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <MeasurementChart points={points} unit={metric === "bmi" ? name : t(lang, "profile.chartKg")} lang={lang} width={420} label={name} />
      {bmi !== null && (
        <div className="mt-3 rounded-2xl bg-pill px-4 py-3">
          <p className="flex flex-wrap items-baseline gap-x-2 text-[15.5px] font-semibold text-foreground">
            <span className="tabular-nums">{t(lang, "bmi.value", { value: numberText(lang, bmi) })}</span>
            <span className="font-normal">{t(lang, `bmi.${bmiCategory(bmi)}`)}</span>
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {t(lang, "bmi.basedOn")}. {t(lang, "bmi.context")}
          </p>
        </div>
      )}
    </section>
  );
}

function History({ lang, measurements, today, readOnly }: { lang: Lang; measurements: Measurement[]; today: string; readOnly: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function remove(id: string) {
    if (!window.confirm(t(lang, "profile.confirmDeleteMeasurement"))) return;
    setDeletingId(id);
    try {
      const res = await deleteMeasurement({ id });
      if (res.ok) {
        toast(t(lang, "toast.measurementDeleted"));
        router.refresh();
      } else {
        toast.error(res.error);
      }
    } catch {
      // Network failure or an expired session: never fail silently.
      toast.error(t(lang, "err.measurementDelete"));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="mt-6" aria-labelledby="twa-all-measurements">
      <h3 id="twa-all-measurements" className={`${SMALL} mb-1`}>
        {t(lang, "measure.history")}
      </h3>
      <ul data-twa-measurement-history>
        {measurements.map((m) => {
          const date = measuredOn(lang, m.measured_on, today);
          const rest = (["waist_cm", "hip_cm", "chest_cm", "arm_cm"] as const).filter((key) => m[key] != null);
          return (
            <li key={m.id} className="flex items-center gap-2 border-t border-border py-2.5 first:border-t-0">
              <div className="min-w-0 flex-1 leading-snug">
                <p className="flex flex-wrap items-baseline gap-x-2.5 text-[16px] font-semibold text-foreground">
                  <span>{date}</span>
                  {m.weight_kg != null && <span className="tabular-nums">{withUnit(lang, "weight_kg", m.weight_kg)}</span>}
                </p>
                {rest.length > 0 && (
                  <p className="text-[14.5px] tabular-nums text-muted-foreground">
                    {rest.map((key) => `${t(lang, NAMES[key])} ${withUnit(lang, key, m[key]!)}`).join(", ")}
                  </p>
                )}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => remove(m.id)}
                  disabled={deletingId === m.id}
                  aria-label={t(lang, "measure.deleteOf", { date })}
                  className={`${TEXT_BUTTON} -mr-3 text-danger`}
                >
                  {t(lang, "common.delete")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A small form of the sheet: one main button, and the way back to the values. */
function SheetForm({
  lang,
  onDone,
  save,
  children,
}: {
  lang: Lang;
  onDone: () => void;
  /** What went wrong, or null when it is saved. */
  save: () => Promise<string | null>;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const problem = await save().catch(() => t(lang, "account.failed"));
    setPending(false);
    if (problem) setError(problem);
    else onDone();
  }

  return (
    <form onSubmit={submit} noValidate>
      {children}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-danger-tint px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} mt-4 disabled:opacity-60`}>
        {t(lang, pending ? "common.saving" : "common.save")}
      </button>
      <button type="button" onClick={onDone} className={`${TEXT_BUTTON} mt-1 flex w-full items-center justify-center gap-1 text-brand`}>
        <ChevronLeft aria-hidden className="size-[18px]" />
        {t(lang, "account.back")}
      </button>
    </form>
  );
}

/** A text field with the number keys: "72,5" is a number in Turkish. */
function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} className={FIELD} />
    </div>
  );
}

const EMPTY = { weight: "", waist: "", hip: "", chest: "", arm: "" };
const REST = [
  ["waist", "profile.waist"],
  ["hip", "profile.hip"],
  ["chest", "profile.chest"],
  ["arm", "profile.arm"],
] as const;

function AddForm({ lang, today, onDone }: { lang: Lang; today: string; onDone: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const id = useId();
  const [date, setDate] = useState(today);
  const [values, setValues] = useState(EMPTY);

  async function save(): Promise<string | null> {
    // The weight is the only one that has to be there.
    if (values.weight.trim() === "") return t(lang, "err.weightRequired");
    const res = await addMeasurement({ measuredOn: date, ...values });
    if (!res.ok) return res.error;
    toast(t(lang, "toast.measurementAdded"));
    router.refresh();
    return null;
  }

  return (
    <SheetForm lang={lang} onDone={onDone} save={save}>
      <div className="grid grid-cols-2 gap-3.5">
        <div className="col-span-2 min-w-0">
          <label htmlFor={id} className={LABEL}>
            {t(lang, "profile.date")}
          </label>
          <input id={id} type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} className={`${FIELD} appearance-none text-left`} />
        </div>
        <div className="col-span-2">
          <NumberField label={t(lang, "profile.weight")} value={values.weight} onChange={(weight) => setValues((v) => ({ ...v, weight }))} />
        </div>
        <p className="col-span-2 -mb-1 text-[15px] text-muted-foreground">{t(lang, "measure.optional")}</p>
        {REST.map(([key, label]) => (
          <NumberField key={key} label={t(lang, label)} value={values[key]} onChange={(value) => setValues((v) => ({ ...v, [key]: value }))} />
        ))}
      </div>
    </SheetForm>
  );
}

/** The height the BMI needs. */
function HeightForm({ lang, heightCm, onDone }: { lang: Lang; heightCm: number | null; onDone: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [height, setHeight] = useState(heightCm ? numberText(lang, heightCm) : "");

  async function save(): Promise<string | null> {
    const res = await saveHeight({ height });
    if (!res.ok) return res.error;
    toast(t(lang, "toast.heightSaved"));
    router.refresh();
    return null;
  }

  return (
    <SheetForm lang={lang} onDone={onDone} save={save}>
      <NumberField label={t(lang, "profile.height")} value={height} onChange={setHeight} />
      <p className="mt-1.5 text-sm text-muted-foreground">{t(lang, "profile.heightHint")}</p>
    </SheetForm>
  );
}
