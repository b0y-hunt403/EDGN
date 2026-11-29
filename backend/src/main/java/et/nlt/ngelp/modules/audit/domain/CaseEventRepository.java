package et.nlt.ngelp.modules.audit.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/**
 * Business timeline entries for a case (application, guarantee, claim, dispute). Audit evidence
 * lives in {@link AuditEvent}; this table exists so the user interface can render an ordered
 * lifecycle narrative without exposing internal audit metadata.
 */
public interface CaseEventRepository extends JpaRepository<CaseEvent, UUID> {

    List<CaseEvent> findByObjectTypeAndObjectIdOrderByOccurredAtAsc(String objectType, String objectId);

    List<CaseEvent> findByObjectTypeAndObjectReferenceOrderByOccurredAtAsc(String objectType,
            String objectReference);

    @Query("select c from CaseEvent c where c.institutionId = :institutionId order by c.occurredAt desc")
    List<CaseEvent> findRecentByInstitution(UUID institutionId);
}