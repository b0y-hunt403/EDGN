package et.nlt.ngelp.common.security;

import java.util.UUID;

import org.springframework.stereotype.Component;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;

@Component
public class AuthorizationService {

    public AuthenticatedActor requireActor() {
        return ActorResolver.current();
    }

    public AuthenticatedActor requireActor(String permission) {
        AuthenticatedActor actor = ActorResolver.current();
        if (!actor.hasPermission(permission)) {
            throw new NgelpException(ErrorCode.FORBIDDEN, "Permission '" + permission + "' is required");
        }
        return actor;
    }

    public boolean hasCrossTenantMandate(AuthenticatedActor actor) {
        return actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR, AuthenticatedActor.Roles.PLATFORM_AUDITOR,
                AuthenticatedActor.Roles.REGULATOR);
    }

    public UUID requireInstitutionId() {
        AuthenticatedActor actor = ActorResolver.current();
        if (actor.institutionId() == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "This operation requires an institution-scoped identity");
        }
        return actor.institutionId();
    }

    public void assertInstitutionAccess(UUID resourceInstitutionId, AuthenticatedActor actor) {
        if (resourceInstitutionId == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED, "Record has no owning institution");
        }
        if (resourceInstitutionId.equals(actor.institutionId())) {
            return;
        }
        if (hasCrossTenantMandate(actor)) {
            return;
        }
        throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                "The requested record belongs to a different institution");
    }

    public void assertPermission(String permission, AuthenticatedActor actor) {
        if (!actor.hasPermission(permission)) {
            throw new NgelpException(ErrorCode.FORBIDDEN, "Permission '" + permission + "' is required");
        }
    }

    public void assertNotSelfApproval(String actorId, String preparedByUserId, String message) {
        if (preparedByUserId != null && preparedByUserId.equals(actorId)) {
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION, message);
        }
    }

    public void assertIssuerAuthority(UUID responsibleIssuerInstitutionId, AuthenticatedActor actor) {
        if (responsibleIssuerInstitutionId == null) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "No responsible issuer institution is recorded for this transaction");
        }
        if (!responsibleIssuerInstitutionId.equals(actor.institutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the responsible issuer institution may record this decision");
        }
    }
}