import { ImportWorkflow } from "@/components/import/ImportWorkflow";
import { PageHeader } from "@/components/PageHeader";
import { findBySlug } from "@/lib/nav";

export default function DataSourcesPage() {
  const item = findBySlug("data-sources");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <ImportWorkflow />
    </>
  );
}
