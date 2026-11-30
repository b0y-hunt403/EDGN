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
import { permissionsForRole } from "./permissions";

export const PERMISSIONS_KEY = "ngelp_permissions";
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(AuditService) private readonly audit?: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    const effective = new Set([
      ...(user?.permissions ?? []),
      ...(user?.role ? permissionsForRole(user.role) : []),
    ]);

    const allowed = required.some((perm) => effective.has(perm));
    if (!allowed) {
      await this.audit
        ?.record({
          actorEmail: user?.email ?? null,
          actorUserId: user?.sub ?? null,
          institutionId: user?.institutionId ?? null,
          action: "AUTHORIZATION_DENIED",
          entityType: "endpoint",
          detail: `Denied ${request.method} ${request.originalUrl} (missing any of: ${required.join(", ")})`,
          correlationId: String(request.headers["x-correlation-id"] ?? ""),
          authorizationOutcome: "DENIED",
        })
        .catch(() => undefined);

      throw new ForbiddenException({
        code: "FORBIDDEN",
        title: "Permission denied",
        detail: `Required permission missing (${required.join(" or ")}).`,
      });
    }
    return true;
  }
}
