import { PageHeader } from "@/components/PageHeader";
import { SourceDataViewer } from "@/components/source/SourceDataViewer";
import { findBySlug } from "@/lib/nav";

export default function SourceDataPage() {
  const item = findBySlug("source-data");
  if (!item) return null;
  return (
    <>
      <PageHeader item={item} />
      <SourceDataViewer />
    </>
  );
}
