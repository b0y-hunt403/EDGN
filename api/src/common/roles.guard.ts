import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuditService } from "./audit.service";
import type { AuthenticatedRequest } from "./jwt-auth.guard";

export const ROLES_KEY = "ngelp_roles";
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(AuditService) private readonly audit?: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const role = request.user?.role;
    if (!role || !required.includes(role)) {
      await this.audit
        ?.record({
          actorEmail: request.user?.email ?? null,
          actorUserId: request.user?.sub ?? null,
          institutionId: request.user?.institutionId ?? null,
          action: "ROLE_ACCESS_DENIED",
          entityType: "endpoint",
          detail: `Role ${role ?? "NONE"} denied on ${request.method} ${request.originalUrl}`,
          correlationId: String(request.headers["x-correlation-id"] ?? ""),
          authorizationOutcome: "DENIED",
        })
        .catch(() => undefined);

      throw new ForbiddenException({
        code: "FORBIDDEN",
        detail: "Your role does not permit this operation.",
      });
    }
    return true;
  }
}
