import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { CreateWorkflowPage } from "@/components/workflow/CreateWorkflowPage";
import { LoadingState } from "@/components/ui";
import { findBySlug } from "@/lib/nav";

export default function NewWorkflowPage() {
  const item = findBySlug("workflows");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <Suspense fallback={<LoadingState label="Loading" />}>
        <CreateWorkflowPage />
      </Suspense>
    </>
  );
}
