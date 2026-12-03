package et.nlt.ngelp.modules.audit;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Component;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;

@Component
public class AuditQueryAuthorizer {

    public List<UUID> allowedInstitutionScope(AuthenticatedActor actor, String readPermission) {
        if (!actor.hasPermission(readPermission)) {
            throw new NgelpException(ErrorCode.FORBIDDEN, "Permission '" + readPermission + "' is required");
        }
        if (actor.institutionId() != null) {
            return List.of(actor.institutionId());
        }
        if (actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR, AuthenticatedActor.Roles.PLATFORM_AUDITOR,
                AuthenticatedActor.Roles.REGULATOR)) {
            return List.of();
        }
        throw new NgelpException(ErrorCode.FORBIDDEN, "No readable institution scope for this identity");
    }

    public boolean isCrossTenantReader(AuthenticatedActor actor) {
        return actor.institutionId() == null && actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR,
                AuthenticatedActor.Roles.PLATFORM_AUDITOR, AuthenticatedActor.Roles.REGULATOR);
    }
}