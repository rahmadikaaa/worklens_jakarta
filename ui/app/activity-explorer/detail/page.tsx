import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ActivityDetail } from "@/components/explorer/ActivityDetail";
import { LoadingState } from "@/components/ui";
import { findBySlug } from "@/lib/nav";
export default function ActivityDetailPage() {
  const item = findBySlug("activity-explorer");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <Suspense fallback={<LoadingState label="Loading Activity" />}>
        <ActivityDetail />
      </Suspense>
    </>
  );
}
