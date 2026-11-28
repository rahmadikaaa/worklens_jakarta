import { OverviewDashboard } from "@/components/overview/OverviewDashboard";
import { PageHeader } from "@/components/PageHeader";
import { findBySlug } from "@/lib/nav";

export default function OverviewPage() {
  const item = findBySlug("");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <OverviewDashboard />
    </>
  );
}
