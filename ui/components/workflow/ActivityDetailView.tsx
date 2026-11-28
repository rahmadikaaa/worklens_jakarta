import type { ReactNode } from "react";
import {
  GAP_DESCRIPTION,
  GAP_DIAGRAM,
  GAP_STEPS,
  linkKind,
  type ActivityDetail,
} from "@/lib/workflows";

const dash = <span className="muted" aria-label="not available">—</span>;
const show = (value: string | null | undefined) => (value && value.trim() !== "" ? value : dash);

function Reference({ value }: { value: string | null | undefined }) {
  const kind = linkKind(value);
  if (kind === "blank") return dash;
  if (kind === "link") {
    const href = (value as string).trim();
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {href}
      </a>
    );
  }
  return <>{value}</>;
}

function Gap({ message, confluence }: { message: string; confluence: string }) {
  const href = linkKind(confluence) === "link" ? confluence.trim() : null;
  return (
    <p className="muted" data-testid="gap">
      {message}
      {href ? (
        <>
          {" "}
          <a href={href} target="_blank" rel="noopener noreferrer">
            Find the documentation in Confluence
          </a>
        </>
      ) : null}
    </p>
  );
}

/** Read-only Activity content from the Activity Master, as two page sections: Activity Information and Documentation.
 *  Description, steps and diagram are not stored in WorkLens, so each shows a fixed not-documented message.
 *  Nothing is derived from other columns. */
export function ActivityDetailView({ detail }: { detail: ActivityDetail }): ReactNode {
  const { title, activity_concat, metadata: m, sop } = detail.activity;
  return (
    <div data-testid="activity-detail">
      <section className="card" aria-label="Activity Information">
        <div className="card-head">
          <h2 className="h3">Activity Information</h2>
          <span className="muted small">From the Activity Master</span>
        </div>
        <dl className="dl dl-tight">
          <dt>Activity</dt>
          <dd>{show(title)}</dd>
          <dt>CONCAT</dt>
          <dd>{show(activity_concat)}</dd>
          <dt>DIV</dt>
          <dd>{show(m.div)}</dd>
          <dt>Department</dt>
          <dd>{show(m.dept)}</dd>
          <dt>Application</dt>
          <dd>{show(m.apps)}</dd>
          <dt>App priority</dt>
          <dd>{show(m.app_priority)}</dd>
          <dt>Type of activity</dt>
          <dd>{show(m.type_activity)}</dd>
          <dt>Type of activity 2</dt>
          <dd>{show(m.type_activity2)}</dd>
          <dt>Category Notes</dt>
          <dd>{show(m.category_notes)}</dd>
          <dt>Prerequisite</dt>
          <dd>{show(m.prerequisite)}</dd>
          <dt>Additional Notes</dt>
          <dd>{show(m.additional_notes)}</dd>
          <dt>SOP</dt>
          <dd>{show(sop.sop_name)}</dd>
          <dt>Link Confluence</dt>
          <dd><Reference value={sop.link_confluence} /></dd>
          <dt>Link IDP</dt>
          <dd><Reference value={sop.link_idp} /></dd>
        </dl>
      </section>
      <section className="card" aria-label="Documentation">
        <div className="card-head">
          <h2 className="h3">Documentation</h2>
        </div>
        <h4>Description</h4>
        <Gap message={GAP_DESCRIPTION} confluence={sop.link_confluence} />
        <h4>Procedural Steps</h4>
        <Gap message={GAP_STEPS} confluence={sop.link_confluence} />
        <h4>Workflow Diagram</h4>
        <Gap message={GAP_DIAGRAM} confluence={sop.link_confluence} />
      </section>
    </div>
  );
}