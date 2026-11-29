"use client";

/**
 * "Does it hurt?" in an open row: a small link that opens an inline panel (not
 * a dialog) with three numbered steps and, only when Alişan's WhatsApp number
 * is set (lib/brand coachWhatsAppUrl), a "Message Alişan" button prefilled
 * with the exercise's name. `number` defaults to COACH_WHATSAPP (tests pass one).
 */
import { useId, useState } from "react";
import { MessageCircle } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { COACH_WHATSAPP, coachWhatsAppUrl } from "@/lib/brand";
import { hurtMessage } from "./workout-text";

export default function HurtPanel({
  lang,
  name,
  number = COACH_WHATSAPP,
  initiallyOpen = false,
}: {
  lang: Lang;
  /** The exercise's name, for the WhatsApp text. */
  name: string;
  number?: string;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const panelId = useId();
  const url = coachWhatsAppUrl(hurtMessage(lang, name), number);

  return (
    // -mt-2 like the mockup: the 44 px target sits closer to the text above it.
    <div className="-mt-2 flex flex-col gap-1.5" data-twa-hurt>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {t(lang, "wo.hurt")}
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-border p-3.5">
            <ol className="list-decimal space-y-1 pl-5 text-[15px] leading-[1.6] text-foreground marker:font-bold">
              <li>{t(lang, "wo.hurt.1")}</li>
              <li>{t(lang, "wo.hurt.2")}</li>
              <li>{t(lang, "wo.hurt.3")}</li>
            </ol>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-border text-[15px] font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <MessageCircle aria-hidden className="h-[18px] w-[18px]" />
                {t(lang, "wo.hurt.msg")}
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
