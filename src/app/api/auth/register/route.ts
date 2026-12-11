import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";

export const dynamic = "force-dynamic";

const RegisterSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(80),
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters."),
  acceptedPrivacy: z.boolean().refine((v) => v === true, {
    message: "Please acknowledge the privacy notice to create an account.",
  }),
});

export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(`auth:register:${getClientIdentifier(request)}`, {
      limit: 12,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        "Too many registration attempts. Please wait a minute and try again.",
        429
      );
    }

    const raw = await request.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid registration details.",
        400
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        "EMAIL_ALREADY_REGISTERED",
        "An account with this email already exists. Try signing in instead.",
        409
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email,
        passwordHash,
        privacyAcknowledgedAt: new Date(),
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
