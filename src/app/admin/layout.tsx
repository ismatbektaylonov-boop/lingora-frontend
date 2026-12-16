import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminLayout } from "@/features/admin/AdminLayout";
import "@/features/admin/admin.css";

export const metadata: Metadata = { title: "Content admin | Lingora" };

export default function Layout({ children }: { children: ReactNode }) {
  return <AdminLayout>{children}</AdminLayout>;
}
