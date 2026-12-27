import { useEffect, useState } from "react";
import { siteApi } from "@/api/admin";
import { onMaintenance } from "@/api/client";
import { ui } from "@/lib/ui";

// Every tab of an office shares one rate limit with the sign-in of its admin.
const CHECK_EVERY_MS = 60_000;
const SPREAD_MS = 15_000;

/** For pages that were open when maintenance began: they stay as they are, with their unsaved work. */
export function MaintenanceNotice() {
  const [phase, setPhase] = useState<"none" | "on" | "over">("none");

  useEffect(() => onMaintenance(() => setPhase("on")), []);

  useEffect(() => {
    if (phase !== "on") return;
    let timer: ReturnType<typeof setTimeout>;
    const checkLater = () => {
      timer = setTimeout(check, CHECK_EVERY_MS + Math.random() * SPREAD_MS);
    };
    const check = () => {
      checkLater();
      if (document.visibilityState !== "visible") return;
      siteApi
        .getStatus()
        .then(({ maintenanceMode }) => {
          if (!maintenanceMode) setPhase("over");
        })
        .catch(() => {});
    };
    checkLater();
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "none") return null;

  return (
    <div className="pointer-events-none [body:has([data-maintenance-page])_&]:hidden fixed inset-x-0 bottom-20 z-[90] flex justify-center px-4">
      <div
        role={phase === "on" ? "alert" : "status"}
        className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-2xl border border-warning/30 bg-surface-raised px-5 py-3 text-sm text-text-primary shadow-xl"
      >
        {phase === "on" ? (
          <p>
            Drawhaus is under maintenance, and nothing is saved until it ends. Keep this page open
            to keep your changes.
          </p>
        ) : (
          <>
            <p>
              Maintenance is over. If you changed a board, your next change on it saves everything.
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSecondary} shrink-0`}
              onClick={() => setPhase("none")}
            >
              Dismiss
            </button>
          </>
        )}
      </div>
    </div>
  );
}
