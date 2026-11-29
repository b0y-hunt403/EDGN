import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";

interface ErrorBody {
  code?: string;
  title?: string;
  detail?: string;
  message?: string | string[];
  fieldErrors?: unknown;
}

/**
 * Normalizes every error onto the NGELP API contract used by the web client:
 * { code, title, status, detail, path, timestamp, correlationId, fieldErrors }.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let code = codeForStatus(status);
    let title = titleForStatus(status);
    let detail = "The request could not be processed.";
    let fieldErrors: unknown;

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      if (typeof body === "string") {
        detail = body;
      } else if (body && typeof body === "object") {
        const parsed = body as ErrorBody;
        code = parsed.code ?? code;
        title = parsed.title ?? title;
        if (Array.isArray(parsed.message)) {
          fieldErrors = parsed.message;
          detail = "Please correct the highlighted fields.";
        } else {
          detail = parsed.detail ?? parsed.message ?? detail;
        }
        if (parsed.fieldErrors) fieldErrors = parsed.fieldErrors;
      }
    } else if (exception instanceof Error) {
      // Server-side detail is logged, never returned to the caller.
      console.error("[ngelp-api]", exception);
    }

    response.status(status).json({
      code,
      title,
      status,
      detail,
      path: request.url,
      timestamp: new Date().toISOString(),
      correlationId: request.headers["x-correlation-id"] ?? null,
      fieldErrors,
    });
  }
}

function codeForStatus(status: number): string {
  switch (status) {
    case 400:
      return "VALIDATION_FAILED";
    case 401:
      return "UNAUTHENTICATED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 429:
      return "RATE_LIMITED";
    default:
      return status >= 500 ? "INTERNAL_ERROR" : "UNKNOWN";
  }
}

function titleForStatus(status: number): string {
  switch (status) {
    case 400:
      return "Request is invalid";
    case 401:
      return "Authentication required";
    case 403:
      return "Permission denied";
    case 404:
      return "Not found";
    case 409:
      return "Conflict";
    case 429:
      return "Too many requests";
    default:
      return status >= 500 ? "Internal server error" : "Request failed";
  }
}
