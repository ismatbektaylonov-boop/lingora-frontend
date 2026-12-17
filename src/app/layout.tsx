import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { LearnerSession } from "@/features/auth/LearnerSession";
import "./globals.css";
import "./learner.css";
import "./feedback.css";
import "./forms.css";

export const metadata: Metadata = {
  title: "Lingora",
  description: "Listening practice in English and Korean.",
};

export const viewport: Viewport = {
  themeColor: "#FAFAF7",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <LearnerSession>{children}</LearnerSession>
      </body>
    </html>
  );
}
