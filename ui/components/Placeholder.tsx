import type { NavItem } from "@/lib/nav";
import { PageHeader } from "./PageHeader";
import { EmptyState } from "./ui";

/** Labeled placeholder for pages built in a later iteration. Never a blank screen. */
export function Placeholder({ item }: { item: NavItem }) {
  const when = item.iteration === null ? "No iteration is planned." : `Full page planned for iteration U${item.iteration}.`;
  return (
    <>
      <PageHeader item={item} />
      <section className="card" aria-label="Page status">
        <EmptyState title="Placeholder page" hint={`${when} Nothing on this page is functional yet.`} />
        <h2 className="h2">Planned components</h2>
        <ul className="plain">
          {item.planned.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
