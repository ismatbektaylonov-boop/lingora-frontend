import Link from "next/link";
import { FeedbackState } from "@/components/FeedbackState";

export default function NotFound() {
  return (
    <FeedbackState
      kind="empty"
      heading="h1"
      title="Page not found"
      description="This page may have moved or the link may be out of date."
    >
      <Link className="button primary" href="/scenes">Browse scenes</Link>
    </FeedbackState>
  );
}
