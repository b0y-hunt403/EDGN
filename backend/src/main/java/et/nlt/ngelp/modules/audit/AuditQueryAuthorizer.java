package et.nlt.ngelp.modules.audit;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Component;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;

/**
 * Resolves the institution scope a caller may query across modules (SRS 9.3).
 *
 * <p>An institution-scoped caller can only ever see its own institution. A platform operator,
 * auditor or regulator sees every institution only when they hold the explicit read/export
 * permission; nothing here widens issuer decision authority.
 */
@Component
public class AuditQueryAuthorizer {

    /** Institutions visible to the caller. Empty list means "no data is readable". */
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

    /** True when the caller may read every institution's audit evidence. */
    public boolean isCrossTenantReader(AuthenticatedActor actor) {
        return actor.institutionId() == null && actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR,
                AuthenticatedActor.Roles.PLATFORM_AUDITOR, AuthenticatedActor.Roles.REGULATOR);
    }
}