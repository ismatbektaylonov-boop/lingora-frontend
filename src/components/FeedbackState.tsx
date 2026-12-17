import type { ReactNode } from "react";

interface FeedbackStateProps {
  kind: "loading" | "empty" | "error";
  title: string;
  description?: string;
  heading?: "h1" | "h2" | "h3" | "h4";
  children?: ReactNode;
}

export function FeedbackState({
  kind,
  title,
  description,
  heading: Heading = "h2",
  children,
}: FeedbackStateProps) {
  const loading = kind === "loading";
  return (
    <div className="panel feedback-state" data-kind={kind}>
      <span className="feedback-state-mark" aria-hidden="true">
        {kind === "error" && "!"}
      </span>
      <div className="feedback-state-body">
        <div
          className="feedback-state-copy"
          role={kind === "error" ? "alert" : "status"}
        >
          {loading ? (
            <p className="feedback-state-title">{title}</p>
          ) : (
            <Heading className="feedback-state-title">{title}</Heading>
          )}
          {description && <p className="feedback-state-description">{description}</p>}
        </div>
        {children && <div className="feedback-state-actions">{children}</div>}
      </div>
    </div>
  );
}
