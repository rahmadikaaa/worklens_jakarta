import type { NavItem } from "@/lib/nav";
import { KIND_HELP } from "@/lib/labels";
import { KindBadge } from "./ui";

export function PageHeader({ item }: { item: NavItem }) {
  return (
    <header className="page-head">
      <p className="muted small">{item.group}</p>
      <div className="page-title">
        <h1>{item.label}</h1>
        <KindBadge kind={item.kind} />
      </div>
      <p className="muted">{item.summary}</p>
      <p className="muted small">{KIND_HELP[item.kind]}</p>
    </header>
  );
}
