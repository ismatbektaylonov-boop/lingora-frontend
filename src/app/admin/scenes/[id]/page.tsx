import { notFound } from "next/navigation";
import { SceneAdminDetail } from "@/features/admin/SceneAdminDetail";

export const metadata = { title: "Manage scene and dialogues | Lingora" };

export default async function Page({ params }: PageProps<"/admin/scenes/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-fA-F]{24}$/.test(id)) notFound();
  return <SceneAdminDetail key={id} id={id} />;
}
