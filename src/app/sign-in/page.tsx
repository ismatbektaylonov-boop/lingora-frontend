import type { Metadata } from "next";
import { SignInScreen } from "@/features/auth/SignInScreen";

export const metadata: Metadata = { title: "Sign in | Lingora" };

export default async function SignIn({
  searchParams,
}: PageProps<"/sign-in">) {
  const { returnTo } = await searchParams;
  const canResume =
    typeof returnTo === "string" &&
    (returnTo === "/progress" ||
      /^\/lesson\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(returnTo) ||
      /^\/admin(?:\/(?:languages|categories|scenes\/[0-9a-fA-F]{24}))?$/.test(returnTo));
  return <SignInScreen returnTo={canResume ? returnTo : "/scenes"} />;
}
