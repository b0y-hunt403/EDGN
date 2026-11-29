package et.nlt.ngelp.modules.claims.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import et.nlt.ngelp.common.persistence.TenantAwareRepository;

public interface ClaimRepository extends TenantAwareRepository<Claim> {

    Optional<Claim> findByReference(String reference);

    List<Claim> findByGuaranteeIdOrderByCreatedAtDesc(UUID guaranteeId);

    List<Claim> findByIssuerInstitutionIdAndStatus(UUID issuerInstitutionId, ClaimStatus status);
}