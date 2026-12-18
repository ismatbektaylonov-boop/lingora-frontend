"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import type { Learner } from "@/api/client";

interface LearnerShellProps {
  children: ReactNode;
  learner?: Learner;
  checkingSession?: boolean;
  signingOut?: boolean;
  signOutError?: string;
  onSignOut: () => void | Promise<void>;
}

export function LearnerShell({
  children,
  learner,
  checkingSession,
  signingOut,
  signOutError,
  onSignOut,
}: LearnerShellProps) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" href="/scenes" aria-label="Lingora home">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            Lingora<span>.</span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <Link
              href="/scenes"
              aria-current={pathname === "/scenes" ? "page" : undefined}
            >
              Scene library
            </Link>
            <Link
              href="/progress"
              aria-current={pathname === "/progress" ? "page" : undefined}
            >
              My progress
            </Link>
            {learner?.role === "ADMIN" && (
              <Link
                href="/admin"
                aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              >
                Admin
              </Link>
            )}
          </nav>
          <div className="account-nav">
            {learner ? (
              <>
                <span className="account-name" title={learner.name}>
                  {learner.name}
                </span>
                <button
                  className="button secondary sign-out"
                  onClick={() => void onSignOut()}
                  disabled={signingOut}
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              !checkingSession && (
                <Link className="button primary" href="/sign-in">
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>
      </header>
      <main ref={main} id="main" className="main-content" tabIndex={-1}>
        {signOutError && (
          <p role="alert" className="notice">
            {signOutError}
          </p>
        )}
        {children}
      </main>
      {!pathname.startsWith("/lesson/") && <footer className="site-footer">
        <span>Lingora</span>
        <span>Listening practice in English and Korean</span>
      </footer>}
    </>
  );
}
