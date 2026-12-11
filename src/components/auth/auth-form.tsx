"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { AlertCircle, BookOpenCheck, Loader2, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AuthFormProps {
  mode: "sign-in" | "sign-up";
  googleEnabled: boolean;
  callbackUrl: string;
}

export function AuthForm({ mode, googleEnabled, callbackUrl }: AuthFormProps) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [acceptedPrivacy, setAcceptedPrivacy] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const safeCallback = callbackUrl.startsWith("/") ? callbackUrl : "/dashboard";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      if (mode === "sign-up") {
        const regRes = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            acceptedPrivacy,
          }),
        });
        const regData = await regRes.json().catch(() => null);
        if (!regRes.ok) {
          throw new Error(regData?.error?.message ?? "Could not create account.");
        }
      }

      const result = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (!result || result.error) {
        throw new Error(
          mode === "sign-up"
            ? "Account created, but automatic sign-in failed. Please sign in below."
            : "Invalid email or password. Please check your credentials and try again."
        );
      }

      toast.success(mode === "sign-up" ? "Welcome to StudyLens!" : "Signed in");
      router.push(safeCallback);
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      await signIn("google", { callbackUrl: safeCallback });
    } catch {
      setErrorMessage("Could not start Google sign-in.");
      setGoogleLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[75vh] w-full max-w-md flex-col justify-center px-4 py-12">
      <Card>
        <CardHeader className="space-y-2 text-center">
          <div className="bg-primary text-primary-foreground mx-auto flex size-10 items-center justify-center rounded-xl">
            <BookOpenCheck className="size-5" aria-hidden="true" />
          </div>
          <CardTitle className="font-serif text-2xl">
            {mode === "sign-in" ? "Sign in to StudyLens" : "Create your StudyLens account"}
          </CardTitle>
          <CardDescription>
            {mode === "sign-in"
              ? "Access your private academic documents, citations, and study archives."
              : "Every student workspace is strictly isolated—only you can view, export, or delete your files."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Google OAuth Button */}
          <div className="space-y-2">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={!googleEnabled || googleLoading || loading}
              onClick={() => void handleGoogleSignIn()}
            >
              {googleLoading ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <svg className="mr-2 size-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
              )}
              Continue with Google
            </Button>

            {!googleEnabled && (
              <p className="text-muted-foreground text-center text-[11px]">
                Google OAuth activates automatically when{" "}
                <code className="font-mono">AUTH_GOOGLE_ID</code> &amp;{" "}
                <code className="font-mono">AUTH_GOOGLE_SECRET</code> are set in{" "}
                <code className="font-mono">.env</code>.
              </p>
            )}
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="border-border w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card text-muted-foreground px-2">or continue with email</span>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="border-destructive/30 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "sign-up" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-xs font-medium">
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    className="border-input bg-background w-full rounded-lg border py-2 pr-3 pl-9 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-xs font-medium">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  autoComplete="email"
                  className="border-input bg-background w-full rounded-lg border py-2 pr-3 pl-9 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium">
                Password{" "}
                {mode === "sign-up" && (
                  <span className="text-muted-foreground font-normal">(min 8 characters)</span>
                )}
              </label>
              <div className="relative">
                <Lock
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                  className="border-input bg-background w-full rounded-lg border py-2 pr-3 pl-9 text-sm"
                />
              </div>
            </div>

            {mode === "sign-up" && (
              <label className="bg-muted/40 flex items-start gap-2.5 rounded-lg border p-3 text-xs">
                <input
                  type="checkbox"
                  checked={acceptedPrivacy}
                  onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-muted-foreground leading-relaxed">
                  I understand how StudyLens stores uploaded documents locally and sends document
                  content to configured AI models strictly for my study extractions.{" "}
                  <Link href="/privacy" className="text-primary font-medium underline">
                    Read Privacy Notice
                  </Link>
                </span>
              </label>
            )}

            <Button type="submit" className="w-full" disabled={loading || googleLoading}>
              {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
              {mode === "sign-in" ? "Sign in" : "Create Account"}
            </Button>
          </form>

          <div className="border-border flex items-center justify-between border-t pt-4 text-xs">
            <span className="text-muted-foreground">
              {mode === "sign-in" ? "New to StudyLens?" : "Already have an account?"}
            </span>
            <Link
              href={
                mode === "sign-in"
                  ? `/sign-up?callbackUrl=${encodeURIComponent(safeCallback)}`
                  : `/sign-in?callbackUrl=${encodeURIComponent(safeCallback)}`
              }
              className="text-primary font-medium hover:underline"
            >
              {mode === "sign-in" ? "Create an account" : "Sign in"}
            </Link>
          </div>
        </CardContent>
      </Card>

      <div className="mt-4 flex items-center justify-center gap-2 text-xs">
        <Badge variant="outline" className="gap-1 font-normal">
          <ShieldCheck className="text-primary size-3.5" aria-hidden="true" />
          Per-user isolated workspace · CSRF &amp; rate-limit protected
        </Badge>
      </div>
    </div>
  );
}
