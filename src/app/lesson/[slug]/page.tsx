import { LessonScreen } from "@/features/lesson/LessonPage";

export const metadata = { title: "Listening lesson | Lingora" };

export default async function Lesson({ params }: PageProps<"/lesson/[slug]">) {
  const { slug } = await params;
  return <LessonScreen slug={slug} />;
}
