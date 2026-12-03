package et.nlt.ngelp.modules.audit.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface CaseEventRepository extends JpaRepository<CaseEvent, UUID> {

    List<CaseEvent> findByObjectTypeAndObjectIdOrderByOccurredAtAsc(String objectType, String objectId);

    List<CaseEvent> findByObjectTypeAndObjectReferenceOrderByOccurredAtAsc(String objectType,
            String objectReference);

    @Query("select c from CaseEvent c where c.institutionId = :institutionId order by c.occurredAt desc")
    List<CaseEvent> findRecentByInstitution(UUID institutionId);
}