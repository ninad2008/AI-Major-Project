import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth-session";
import { isGoogleAuthConfigured } from "@/lib/env";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = {
  title: "Create Account",
};

export const dynamic = "force-dynamic";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const user = await getSessionUser();
  const params = await searchParams;
  const callbackUrl = params.callbackUrl || "/dashboard";

  if (user) {
    redirect(callbackUrl.startsWith("/") ? callbackUrl : "/dashboard");
  }

  return (
    <AuthForm mode="sign-up" googleEnabled={isGoogleAuthConfigured()} callbackUrl={callbackUrl} />
  );
}
