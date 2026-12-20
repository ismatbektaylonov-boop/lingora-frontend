import type { Metadata } from "next";
import { FavoritesScreen } from "@/features/catalog/FavoritesScreen";

export const metadata: Metadata = { title: "Favorites" };

export default function FavoritesPage() {
  return <FavoritesScreen />;
}
