import { PageHeader } from "@/components/PageHeader";
import { AssessmentList } from "@/components/assessment/AssessmentList";
import { findBySlug } from "@/lib/nav";

export default function AssessmentPage() {
  const item = findBySlug("assessment");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <AssessmentList />
    </>
  );
}