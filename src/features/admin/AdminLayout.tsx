"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLearnerSession } from "@/features/auth/LearnerSession";
import { RequireSession } from "@/features/auth/RequireSession";

const sections = [
  { href: "/admin", label: "Scenes" },
  { href: "/admin/languages", label: "Languages" },
  { href: "/admin/categories", label: "Categories" },
];

export function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session } = useLearnerSession();

  return (
    <RequireSession returnTo={pathname}>
      {session.state === "signedIn" && session.learner.role === "ADMIN" ? (
        <div className="admin">
          <header className="admin-banner">
            <h1>Content admin</h1>
            <p>Manage the scenes learners practice and the catalog they browse.</p>
          </header>
          <div className="admin-layout">
            <nav aria-label="Content management" className="admin-nav">
              {sections.map(({ href, label }) => {
                const current = pathname === href ||
                  (href === "/admin" && pathname.startsWith("/admin/scenes/"));
                return (
                  <Link key={href} href={href} aria-current={current ? "page" : undefined}>
                    {label}
                  </Link>
                );
              })}
            </nav>
            <div className="admin-content">{children}</div>
          </div>
        </div>
      ) : (
        <section className="panel empty-state">
          <h1>Admin access required</h1>
          <p>Sign in with an administrator account to manage Lingora content.</p>
          <Link className="button primary" href="/scenes">Back to scene library</Link>
        </section>
      )}
    </RequireSession>
  );
}
