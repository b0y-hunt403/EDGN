package et.nlt.ngelp.modules.audit.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import et.nlt.ngelp.modules.audit.domain.AuditEvent.ActorKind;

/** Read access to the append-only audit trail. */
public interface AuditEventRepository
        extends JpaRepository<AuditEvent, UUID>, JpaSpecificationExecutor<AuditEvent> {

    @Query("select coalesce(max(e.sequenceNo), 0) from AuditEvent e")
    long findMaxSequenceNo();

    @Query("select e.entryHash from AuditEvent e order by e.sequenceNo desc limit 1")
    String findLatestEntryHash();

    @Query("select e from AuditEvent e where e.correlationId = :correlationId order by e.sequenceNo asc")
    java.util.List<AuditEvent> findByCorrelationId(String correlationId);

    @Query("select e from AuditEvent e where e.objectType = :objectType and e.objectId = :objectId order by e.sequenceNo asc")
    java.util.List<AuditEvent> findByObject(String objectType, String objectId);

    Page<AuditEvent> findByInstitutionIdAndOccurredAtBetween(UUID institutionId, Instant from, Instant to,
            Pageable pageable);
}