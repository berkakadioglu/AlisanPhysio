"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import {
  browserExportEnv,
  createExportWatch,
  type ExportStart,
  type ExportWatch,
  type ExportWatchState,
} from "@/lib/pdf-download";
import { exportDevice, type ExportDevice } from "@/lib/pdf-export-protocol";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";

const noSubscribe = () => () => {};

/** The device class for the PDF decision ("other" during the server render and hydration). */
export function useExportDevice(): ExportDevice {
  return useSyncExternalStore(
    noSubscribe,
    () => exportDevice(navigator),
    () => "other",
  );
}

/**
 * A saved-export watch for one control (src/lib/pdf-download.ts): start()
 * navigates inside the tap, a failure shows the red toast, the 25 s watchdog
 * turns the state "stalled" (with its plain link), and a page restored from
 * the back-forward cache is idle again.
 */
export function useExportWatch() {
  const { t } = useI18n();
  const toast = useToast();
  const [state, setState] = useState<ExportWatchState>({ phase: "idle" });
  const watch = useRef<ExportWatch | null>(null);
  const failed = useEffectEvent(() => toast.error(t("export.failed")));

  useEffect(() => {
    const w = createExportWatch(browserExportEnv(), { onChange: setState, onFail: () => failed() });
    watch.current = w;
    return () => {
      w.dispose();
      watch.current = null;
    };
  }, []);

  const start = useCallback((args: ExportStart) => watch.current?.start(args), []);
  const dismiss = useCallback(() => watch.current?.dismiss(), []);
  return { state, start, dismiss };
}
