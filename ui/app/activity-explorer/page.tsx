import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ActivityExplorer } from "@/components/explorer/ActivityExplorer";
import { LoadingState } from "@/components/ui";
import { findBySlug } from "@/lib/nav";
export default function ActivityExplorerPage() {
  const item = findBySlug("activity-explorer");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <Suspense fallback={<LoadingState label="Loading Activities" />}>
        <ActivityExplorer />
      </Suspense>
    </>
  );
}
