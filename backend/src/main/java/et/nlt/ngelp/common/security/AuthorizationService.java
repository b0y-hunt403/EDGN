package et.nlt.ngelp.common.security;

import java.util.UUID;

import org.springframework.stereotype.Component;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;

/**
 * Object-level, institution-level and permission-level authorization checks applied by every
 * application service (SRS 4.1, 9.2, 9.3).
 *
 * <p>Design rules enforced here:
 * <ul>
 * <li>Institution scope is derived from the validated token, never from a client-supplied
 * institution identifier.</li>
 * <li>A caller bound to institution A can never read or mutate institution B's record, including
 * through altered identifiers, pagination, filters, exports or asynchronous jobs.</li>
 * <li>Platform operator roles permit explicitly supported cross-tenant read/support operations only
 * and never confer issuer decision authority.</li>
 * </ul>
 */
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

    /** True when the caller holds a platform operator/auditor/regulator mandate. */
    public boolean hasCrossTenantMandate(AuthenticatedActor actor) {
        return actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR, AuthenticatedActor.Roles.PLATFORM_AUDITOR,
                AuthenticatedActor.Roles.REGULATOR);
    }

    /**
     * Institution binding of the caller. Platform-level identities without an institution binding
     * are rejected here; services that legitimately support cross-tenant operator reads must call
     * {@link #hasCrossTenantMandate(AuthenticatedActor)} explicitly instead.
     */
    public UUID requireInstitutionId() {
        AuthenticatedActor actor = ActorResolver.current();
        if (actor.institutionId() == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "This operation requires an institution-scoped identity");
        }
        return actor.institutionId();
    }

    /**
     * Core tenant-isolation check. {@code resourceInstitutionId} is always the institution recorded
     * on the stored record, never anything supplied by the caller.
     */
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

    /** @throws NgelpException {@link ErrorCode#FORBIDDEN} when the caller lacks the permission. */
    public void assertPermission(String permission, AuthenticatedActor actor) {
        if (!actor.hasPermission(permission)) {
            throw new NgelpException(ErrorCode.FORBIDDEN, "Permission '" + permission + "' is required");
        }
    }

    /**
     * Separation of duties: the actor who created or prepared a controlled action may not also check
     * or approve it (SRS 3.7, 4.1, 10.9).
     */
    public void assertNotSelfApproval(String actorId, String preparedByUserId, String message) {
        if (preparedByUserId != null && preparedByUserId.equals(actorId)) {
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION, message);
        }
    }

    /**
     * Only the responsible issuer institution may record issuer-authoritative decisions. The
     * platform never originates underwriting, issuance, claim or settlement decisions
     * (SRS 2.2, 4.5, 4.6, 4.9).
     */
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