package et.nlt.ngelp.modules.approvals;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.modules.approvals.ApprovalController.ApprovalTaskResponse;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTask;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskRepository;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskStatus;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskType;
import jakarta.persistence.criteria.Predicate;

/** Institution-scoped approval queue search (SRS 9.3). */
@Service
public class ApprovalQueryService {

    private final ApprovalTaskRepository repository;
    private final AuthorizationService authorizationService;

    public ApprovalQueryService(ApprovalTaskRepository repository, AuthorizationService authorizationService) {
        this.repository = repository;
        this.authorizationService = authorizationService;
    }

    @Transactional(readOnly = true)
    public PageResponse<ApprovalTaskResponse> search(AuthenticatedActor actor, ApprovalTaskType taskType,
            ApprovalTaskStatus status, ApprovalStage stage, Pageable pageable) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.APPROVAL_READ, actor);
        boolean crossTenant = actor.institutionId() == null && authorizationService.hasCrossTenantMandate(actor);
        var specification = (org.springframework.data.jpa.domain.Specification<ApprovalTask>) (root, query, cb) -> {
            List<Predicate> predicates = new java.util.ArrayList<>();
            if (!crossTenant) {
                predicates.add(cb.equal(root.get("institutionId"), actor.institutionId()));
            }
            if (taskType != null) {
                predicates.add(cb.equal(root.get("taskType"), taskType));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (stage != null) {
                predicates.add(cb.equal(root.get("stage"), stage));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Page<ApprovalTask> page = repository.findAll(specification, pageable);
        return PageResponse.from(page, this::toResponse);
    }

    public ApprovalTaskResponse toResponse(ApprovalTask task) {
        return ApprovalTaskResponse.from(task);
    }

    public List<ApprovalTaskResponse> toResponses(List<ApprovalTask> tasks) {
        return tasks.stream().map(this::toResponse).toList();
    }
}