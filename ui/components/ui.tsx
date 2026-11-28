import type { ReactNode } from "react";
import type { Kind } from "@/lib/nav";
import { KIND_HELP, KIND_LABEL, MOCK_NOTE } from "@/lib/labels";
import type { Tone } from "@/lib/mock/overview";
import { Icon } from "./Icon";

// Glyph per tone: colour is never the only signal.
const GLYPH: Record<Tone, string> = { success: "✓", warning: "!", error: "✕", neutral: "–", info: "i" };
const TONE_WORD: Record<Tone, string> = {
  success: "Success",
  warning: "Warning",
  error: "Error",
  neutral: "Neutral",
  info: "Information",
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`badge badge-${tone}`}>
      <span aria-hidden="true" className="badge-glyph">{GLYPH[tone]}</span>
      <span className="sr-only">{TONE_WORD[tone]}: </span>
      {children}
    </span>
  );
}

export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span className={`kind kind-${kind}`} title={KIND_HELP[kind]}>
      {KIND_LABEL[kind]}
    </span>
  );
}

export function MockTag() {
  return (
    <span className="mock-tag" title={MOCK_NOTE}>
      Mock
    </span>
  );
}

/** `mock` (default true) shows the Mock tag. Pages with real data pass mock={false}; `tag` then labels the basis, e.g. Estimate. */
export function KpiCard({
  label,
  value,
  unit,
  mock = true,
  tag,
  hint,
}: {
  label: string;
  value: number | string;
  unit: string;
  mock?: boolean;
  tag?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <section className="card kpi" aria-label={label}>
      <div className="kpi-head">
        <h3>{label}</h3>
        {mock ? <MockTag /> : tag}
      </div>
      <p className="kpi-value">{typeof value === "number" ? value.toLocaleString("en-US") : value}</p>
      <p className="muted">{unit}</p>
      {hint ? <p className="kpi-hint">{hint}</p> : null}
    </section>
  );
}

export function ChartCard({
  title,
  unit,
  children,
  className = "",
  mock = true,
}: {
  title: string;
  unit?: string;
  children: ReactNode;
  className?: string;
  /** Default true: shows the Mock tag and note. Pages with real data pass mock={false}. */
  mock?: boolean;
}) {
  return (
    <section className={`card ${className}`} aria-label={title}>
      <div className="card-head">
        <h3>{title}</h3>
        {mock ? <MockTag /> : null}
      </div>
      {unit ? <p className="muted small">{unit}</p> : null}
      {children}
      {mock ? <p className="muted small note">{MOCK_NOTE}</p> : null}
    </section>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="state" role="status">
      <Icon name="info" size={28} />
      <p className="state-title">{title}</p>
      {hint ? <p className="muted">{hint}</p> : null}
    </div>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <div className="skeleton" aria-hidden="true" />
      <div className="skeleton short" aria-hidden="true" />
      <div className="skeleton" aria-hidden="true" />
      <p className="muted">{label}…</p>
    </div>
  );
}

export function ErrorState({ title, hint, onRetry }: { title: string; hint?: string; onRetry?: () => void }) {
  return (
    <div className="state state-error" role="alert">
      <Icon name="alert" size={28} />
      <p className="state-title">{title}</p>
      {hint ? <p className="muted">{hint}</p> : null}
      {onRetry ? (
        <button type="button" className="btn" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
