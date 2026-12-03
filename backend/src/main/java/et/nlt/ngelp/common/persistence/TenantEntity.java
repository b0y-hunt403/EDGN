package et.nlt.ngelp.common.persistence;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.common.security.AuthenticatedActor;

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