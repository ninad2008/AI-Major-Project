import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createCollectionSchema = z.object({
  name: z.string().trim().min(1, "Course name is required").max(80),
  description: z.string().trim().max(240).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code")
    .optional(),
});

export async function GET() {
  try {
    const user = await requireAuthUser();
    const collections = await prisma.collection.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { documents: true } },
      },
    });
    return okResponse(collections);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const parsed = createCollectionSchema.parse(body);

    const collection = await prisma.collection.create({
      data: {
        userId: user.id,
        name: parsed.name,
        description: parsed.description ?? null,
        color: parsed.color ?? "#1B5E63",
      },
      include: {
        _count: { select: { documents: true } },
      },
    });

    return okResponse(collection, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
