import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  preferredModel: string;
  defaultReadingLevel: "SIMPLE" | "STANDARD" | "DETAILED";
  privacyAcknowledgedAt: string | null;
  hasPassword: boolean;
  providers: string[];
}

export async function getSessionUser(): Promise<AuthenticatedUser | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      accounts: { select: { provider: true } },
    },
  });

  if (!user) return null;

  const level =
    user.defaultReadingLevel === "SIMPLE" || user.defaultReadingLevel === "DETAILED"
      ? user.defaultReadingLevel
      : "STANDARD";

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    preferredModel: user.preferredModel,
    defaultReadingLevel: level,
    privacyAcknowledgedAt: user.privacyAcknowledgedAt?.toISOString() ?? null,
    hasPassword: Boolean(user.passwordHash),
    providers: user.accounts.map((a) => a.provider),
  };
}

export async function requireAuthUser(): Promise<AuthenticatedUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError("UNAUTHORIZED", "Please sign in to access your StudyLens workspace.", 401);
  }
  return user;
}

export async function requirePageUser(callbackPath = "/dashboard"): Promise<AuthenticatedUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(callbackPath)}`);
  }
  return user;
}
