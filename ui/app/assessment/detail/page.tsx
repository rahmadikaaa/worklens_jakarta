import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { AssessmentDetail } from "@/components/assessment/AssessmentDetail";
import { LoadingState } from "@/components/ui";
import { findBySlug } from "@/lib/nav";

export default function AssessmentDetailPage() {
  const item = findBySlug("assessment");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <Suspense fallback={<LoadingState label="Loading assessment" />}>
        <AssessmentDetail />
      </Suspense>
    </>
  );
}