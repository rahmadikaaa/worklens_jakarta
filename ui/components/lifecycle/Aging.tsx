import { AGING_WARN_DAYS, stageAgingDays } from "@/lib/lifecycle/logic";
import type { Workflow } from "@/lib/lifecycle/types";

export function Aging({ w, now }: { w: Workflow; now: Date }) {
  const d = stageAgingDays(w, now);
  const slow = d >= AGING_WARN_DAYS && w.currentStage !== "Live / Operational";
  return (
    <span className={slow ? "aging aging-slow" : "aging"} title={slow ? `In this stage for ${AGING_WARN_DAYS}+ days` : undefined}>
      {d} {d === 1 ? "day" : "days"}
      {slow ? <span className="sr-only"> (slow)</span> : null}
    </span>
  );
}


