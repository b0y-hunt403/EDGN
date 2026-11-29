import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

export interface NgelpPrincipal {
  sub: string;
  email: string;
  role: string;
  institutionId: string | null;
  iat?: number;
  exp?: number;
}

export type AuthenticatedRequest = Request & { user?: NgelpPrincipal };

function readCookie(cookieHeader: string | undefined, name: string): string | null {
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
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const token = bearer || readCookie(request.headers.cookie, "ngelp_token");

    if (!token) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        detail: "A valid Bearer access token or session cookie is required.",
      });
    }
    try {
      request.user = await this.jwt.verifyAsync<NgelpPrincipal>(token);
      return true;
    } catch {
      throw new UnauthorizedException({
        code: "INVALID_TOKEN",
        detail: "The access token is invalid or has expired.",
      });
    }
  }
}
