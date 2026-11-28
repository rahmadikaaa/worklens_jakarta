import { PageHeader } from "@/components/PageHeader";
import { LifecyclePipeline } from "@/components/lifecycle/LifecyclePipeline";
import { findBySlug } from "@/lib/nav";

export default function LifecyclePipelinePage() {
  const item = findBySlug("lifecycle-pipeline");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <LifecyclePipeline />
    </>
  );
}
