package et.nlt.ngelp.modules.disputes.domain;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import et.nlt.ngelp.common.persistence.TenantAwareRepository;

public interface DisputeCaseRepository extends TenantAwareRepository<DisputeCase> {

    Optional<DisputeCase> findByCaseNumber(String caseNumber);

    List<DisputeCase> findByGuaranteeIdOrderByOpenedAtDesc(UUID guaranteeId);
}