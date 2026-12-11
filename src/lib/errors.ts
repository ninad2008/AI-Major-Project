import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { captureServerError } from "@/lib/monitoring";

export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: string, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function okResponse<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function errorResponse(
  error: unknown,
  context?: { route?: string; method?: string; requestId?: string }
) {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: error.flatten(),
        },
      },
      { status: 400 }
    );
  }

  const captured = captureServerError(error, {
    source: "api:errorResponse",
    statusCode: 500,
    route: context?.route,
    method: context?.method,
    requestId: context?.requestId,
  });

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred. Please try again.",
        errorId: captured.id,
      },
    },
    { status: 500 }
  );
}
