package et.nlt.ngelp.modules.registry.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GuaranteeVersionRepository extends JpaRepository<GuaranteeVersion, UUID> {

    List<GuaranteeVersion> findByGuaranteeIdOrderByVersionNumberAsc(UUID guaranteeId);

    Optional<GuaranteeVersion> findByGuaranteeIdAndVersionNumber(UUID guaranteeId, Integer versionNumber);

    Optional<GuaranteeVersion> findFirstByGuaranteeIdAndCurrentTrue(UUID guaranteeId);

    long countByGuaranteeId(UUID guaranteeId);
}