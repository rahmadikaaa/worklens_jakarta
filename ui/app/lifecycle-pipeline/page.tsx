import { PageHeader } from "@/components/PageHeader";
import { TbaWorkspace } from "@/components/tba/TbaWorkspace";
import { findBySlug } from "@/lib/nav";

export default function LifecyclePipelinePage() {
  const item = findBySlug("lifecycle-pipeline");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <TbaWorkspace />
    </>
  );
}
