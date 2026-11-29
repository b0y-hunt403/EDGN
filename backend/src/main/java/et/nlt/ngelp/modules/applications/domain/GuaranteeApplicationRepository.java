package et.nlt.ngelp.modules.applications.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GuaranteeApplicationRepository
        extends JpaRepository<GuaranteeApplication, UUID>, JpaSpecificationExecutor<GuaranteeApplication> {

    Optional<GuaranteeApplication> findByReference(String reference);

    Optional<GuaranteeApplication> findByReferenceAndInstitutionId(String reference, UUID institutionId);

    boolean existsByExternalReferenceAndInstitutionId(String externalReference, UUID institutionId);

    /**
     * Open applications already routed to this issuer under the same configurable external reference.
     * Configurable duplicate prevention (SRS 4.4).
     */
    List<GuaranteeApplication> findByIssuerInstitutionIdAndExternalReferenceAndStatusNotIn(UUID issuerInstitutionId,
            String externalReference, java.util.Collection<ApplicationStatus> excludedStatuses);
}