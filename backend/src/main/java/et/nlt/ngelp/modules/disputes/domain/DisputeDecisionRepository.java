package et.nlt.ngelp.modules.disputes.domain;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DisputeDecisionRepository extends JpaRepository<DisputeDecision, UUID> {

    List<DisputeDecision> findByDisputeCaseIdOrderByDecidedAtAsc(UUID disputeCaseId);
}