import { PageHeader } from "@/components/PageHeader";
import { WorkflowRegistry } from "@/components/workflow/WorkflowRegistry";
import { findBySlug } from "@/lib/nav";

export default function WorkflowsPage() {
  const item = findBySlug("workflows");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <WorkflowRegistry />
    </>
  );
}
