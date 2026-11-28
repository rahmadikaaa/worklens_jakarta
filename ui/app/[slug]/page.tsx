import { notFound } from "next/navigation";
import { Placeholder } from "@/components/Placeholder";
import { NAV, findBySlug } from "@/lib/nav";

export const dynamicParams = false;

export function generateStaticParams() {
  return NAV.filter((n) => n.slug !== "" && !n.built).map((n) => ({ slug: n.slug }));
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = findBySlug(slug);
  if (!item || item.slug === "" || item.built) notFound();
  return <Placeholder item={item} />;
}
