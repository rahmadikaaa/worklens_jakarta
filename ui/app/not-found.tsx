import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <section className="card">
      <EmptyState title="Page not found" hint="This route does not exist in the mockup." />
      <p>
        <Link href="/" className="btn">
          Back to Overview
        </Link>
      </p>
    </section>
  );
}
