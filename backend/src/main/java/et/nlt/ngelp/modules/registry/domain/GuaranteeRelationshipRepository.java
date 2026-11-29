package et.nlt.ngelp.modules.registry.domain;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GuaranteeRelationshipRepository extends JpaRepository<GuaranteeRelationship, UUID> {

    List<GuaranteeRelationship> findByGuaranteeId(UUID guaranteeId);

    List<GuaranteeRelationship> findByRelatedGuaranteeId(UUID relatedGuaranteeId);
}