package et.nlt.ngelp.modules.registry.domain;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GuaranteeStatusHistoryRepository extends JpaRepository<GuaranteeStatusHistory, UUID> {

    List<GuaranteeStatusHistory> findByGuaranteeIdOrderByOccurredAtAsc(UUID guaranteeId);
}