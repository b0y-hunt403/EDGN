package et.nlt.ngelp.common.persistence;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.common.security.AuthenticatedActor;

/**
 * Base class for institution-owned (tenant) records.
 *
 * <p>The owning institution is stamped from the authenticated token on first persist, and the column
 * is {@code updatable = false}, so a caller can never move a record into or out of another
 * institution's scope (SRS 9.3).
 *
 * <p>Note on updates: several NGELP records are <em>party</em> records rather than single-tenant
 * records - an application, claim or dispute is owned by one institution but is legitimately written
 * by its counterparty institutions (the responsible issuer, the designated beneficiary). Their
 * write authorization is therefore enforced by the party-access checks in the owning module's
 * service ({@code assertPartyAccess}), not by a blanket "only the owner may update" rule here.
 */
@MappedSuperclass
public abstract class TenantEntity extends BaseEntity {

    @Column(name = "institution_id", nullable = false, updatable = false)
    private UUID institutionId;

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    @PrePersist
    void stampInstitution() {
        if (institutionId == null) {
            institutionId = requireContextInstitution();
        } else {
            assertContextInstitution(institutionId);
        }
    }

    private void assertContextInstitution(UUID candidate) {
        AuthenticatedActor actor = currentActor();
        if (actor == null) {
            return;
        }
        if (actor.institutionId() == null) {
            // Platform-level identities (operator, auditor, regulator, scheduled jobs) may manage
            // records across institutions, but every such action is written to the audit trail with
            // the explicit operator mandate recorded.
            return;
        }
        if (!candidate.equals(actor.institutionId())) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "Record does not belong to the caller's institution");
        }
    }

    private UUID requireContextInstitution() {
        AuthenticatedActor actor = currentActor();
        if (actor == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "Institution-scoped records require an institution-bound identity");
        }
        if (actor.institutionId() == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "This identity is not bound to an institution");
        }
        return actor.institutionId();
    }

    private static AuthenticatedActor currentActor() {
        try {
            return ActorResolver.current();
        } catch (RuntimeException ex) {
            return null;
        }
    }
}