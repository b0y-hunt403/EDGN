import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import type { Pool } from "pg";
import { PG_POOL } from "../database";
import { permissionsForRole } from "./permissions";

export interface NgelpPrincipal {
  sub: string;
  email: string;
  role: string;
  permissions: string[];
  institutionId: string | null;
  tenantId?: string | null;
  sessionId?: string | null;
  tokenType?: "USER" | "SERVICE";
  iat?: number;
  exp?: number;
}

export type AuthenticatedRequest = Request & { user?: NgelpPrincipal };

export function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @Optional() @Inject(PG_POOL) private readonly pool?: Pool,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    const bearer = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
    const token = bearer || readCookie(request.headers.cookie, "ngelp_token");

    if (!token) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        detail: "A valid Bearer access token or session cookie is required.",
      });
    }
    let payload: Partial<NgelpPrincipal>;
    try {
      payload = await this.jwt.verifyAsync<Partial<NgelpPrincipal>>(token);
      if (!payload.sub || !payload.role) {
        throw new Error("Invalid claims");
      }
    } catch {
      throw new UnauthorizedException({
        code: "INVALID_TOKEN",
        detail: "The access token is invalid or has expired.",
      });
    }

    // Enforce live user / session / institution / service active status on every request
    if (this.pool) {
      if (payload.tokenType === "SERVICE") {
        const svcRes = await this.pool.query<{
          status: string;
          institution_id: string;
          inst_status: string;
        }>(
          `SELECT s.status, s.institution_id, i.status AS inst_status
           FROM service_api_client s
           JOIN institution i ON i.id = s.institution_id
           WHERE s.id = $1
           LIMIT 1`,
          [payload.sub],
        );
        const svc = svcRes.rows[0];
        if (!svc || svc.status !== "ACTIVE" || svc.inst_status !== "ACTIVE") {
          throw new ForbiddenException({
            code: "SERVICE_ACCOUNT_INACTIVE",
            detail: "Service client or institution is suspended or inactive.",
          });
        }
      } else {
        const userRes = await this.pool.query<{
          status: string;
          role_code: string;
          institution_id: string | null;
          inst_status: string | null;
          session_revoked_at: Date | null;
        }>(
          `SELECT u.status, u.role_code, u.institution_id, i.status AS inst_status,
                  s.revoked_at AS session_revoked_at
           FROM platform_user u
           LEFT JOIN institution i ON i.id = u.institution_id
           LEFT JOIN user_session s ON s.id::text = $2
           WHERE u.id = $1
           LIMIT 1`,
          [payload.sub, payload.sessionId ?? ""],
        );
        const u = userRes.rows[0];
        if (!u || u.status !== "ACTIVE") {
          throw new ForbiddenException({
            code: "ACCOUNT_NOT_ACTIVE",
            detail: "Your account is suspended or inactive.",
          });
        }
        if (u.inst_status && u.inst_status !== "ACTIVE") {
          throw new ForbiddenException({
            code: "INSTITUTION_NOT_ACTIVE",
            detail: "Your institution is suspended or awaiting activation.",
          });
        }
        if (payload.sessionId && u.session_revoked_at) {
          throw new UnauthorizedException({
            code: "SESSION_REVOKED",
            detail: "This session has been revoked. Please sign in again.",
          });
        }
      }
    }

    request.user = {
      sub: payload.sub,
      email: payload.email ?? "",
      role: payload.role,
      permissions:
        Array.isArray(payload.permissions) && payload.permissions.length > 0
          ? payload.permissions
          : permissionsForRole(payload.role),
      institutionId: payload.institutionId ?? null,
      tenantId: payload.tenantId ?? null,
      sessionId: payload.sessionId ?? null,
      tokenType: payload.tokenType ?? "USER",
      iat: payload.iat,
      exp: payload.exp,
    };
    return true;
  }
}
