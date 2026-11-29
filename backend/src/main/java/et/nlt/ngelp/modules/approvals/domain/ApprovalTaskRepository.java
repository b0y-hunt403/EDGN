package et.nlt.ngelp.modules.approvals.domain;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;

import et.nlt.ngelp.common.persistence.TenantAwareRepository;

public interface ApprovalTaskRepository extends TenantAwareRepository<ApprovalTask> {

    Optional<ApprovalTask> findByReference(String reference);

    List<ApprovalTask> findByObjectTypeAndObjectIdOrderByCreatedAtAsc(String objectType, String objectId);

    List<ApprovalTask> findByObjectTypeAndObjectIdAndStatus(String objectType, String objectId,
            ApprovalTaskStatus status);

    Optional<ApprovalTask> findFirstByObjectTypeAndObjectIdAndStageAndStatusOrderByCreatedAtDesc(String objectType,
            String objectId, ApprovalStage stage, ApprovalTaskStatus status);

    long countByObjectTypeAndObjectIdAndStageAndStatus(String objectType, String objectId, ApprovalStage stage,
            ApprovalTaskStatus status);

    Page<ApprovalTask> findByInstitutionIdAndStatus(UUID institutionId, ApprovalTaskStatus status,
            Pageable pageable);
}