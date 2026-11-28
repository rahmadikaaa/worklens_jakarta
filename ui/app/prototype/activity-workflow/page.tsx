import { PageHeader } from "@/components/PageHeader";
import { ActivityWorkflowPrototype } from "@/components/prototype/ActivityWorkflowPrototype";
import type { NavItem } from "@/lib/nav";

// PROTOTYPE ONLY. Isolated route for UX review. Not in NAV or the sidebar, so the Shell shows the mock-data banner.
const ITEM: NavItem = {
  slug: "prototype/activity-workflow",
  label: "Activity → Workflow → Lifecycle (prototype)",
  group: "Workspace",
  icon: "flow",
  kind: "concept_preview",
  iteration: null,
  summary: "Interactive UX prototype: explore an Activity, create its Workflow in context, then manage it in Lifecycle & Pipeline.",
  planned: ["UX review only"],
};

export default function ActivityWorkflowPrototypePage() {
  return (
    <>
      <PageHeader item={ITEM} />
      <ActivityWorkflowPrototype />
    </>
  );
}
