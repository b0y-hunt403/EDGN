package et.nlt.ngelp.modules.approvals;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.common.util.ReferenceGenerator;
import et.nlt.ngelp.modules.approvals.domain.ApprovalDecisionType;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTask;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskRepository;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskStatus;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskType;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;

/**
 * Explicit, configurable maker-checker-approver workflow with enforced separation of duties
 * (SRS 3.7, 4.1, 10.9, AC04).
 *
 * <p>Controls enforced on every decision:
 * <ol>
 * <li>The decider must belong to the institution whose authority the decision exercises.</li>
 * <li>The decider must hold the {@code approval:decide} permission and the stage's required role.</li>
 * <li>The user who prepared the action may not check or approve the same chain (self-approval).</li>
 * <li>A user who already decided an earlier stage of the same chain may not decide a later stage.</li>
 * <li>Terminal tasks cannot be decided again; every decision is preserved and audited.</li>
 * </ol>
 */
@Service
public class ApprovalService {

    private final ApprovalTaskRepository repository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;
    private final ReferenceGenerator referenceGenerator;

    public ApprovalService(ApprovalTaskRepository repository, AuthorizationService authorizationService,
            AuditService auditService, ReferenceGenerator referenceGenerator) {
        this.repository = repository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
        this.referenceGenerator = referenceGenerator;
    }

    @Transactional
    public ApprovalTask openTask(UUID institutionId, ApprovalTaskType taskType, String objectType, UUID objectId,
            String objectReference, ApprovalStage stage, String requiredRole, String preparedByUserId,
            BigDecimal amount, String currency, String ruleVersion, Instant dueAt) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPROVAL_READ);
        authorizationService.assertInstitutionAccess(institutionId, actor);

        ApprovalTask task = new ApprovalTask();
        task.setReference(referenceGenerator.approvalReference());
        task.setInstitutionId(institutionId);
        task.setTaskType(taskType);
        task.setObjectType(objectType);
        task.setObjectId(String.valueOf(objectId));
        task.setObjectReference(objectReference);
        task.setStage(stage);
        task.setStatus(ApprovalTaskStatus.PENDING);
        task.setRequiredRole(requiredRole);
        task.setPreparedByUserId(preparedByUserId);
        task.setAmount(amount);
        task.setCurrency(currency);
        task.setRuleVersion(ruleVersion);
        task.setDueAt(dueAt);
        ApprovalTask saved = repository.save(task);

        auditService.record(AuditActions.APPROVAL_TASK_CREATED, objectType, objectId, objectReference,
                institutionId, ruleVersion, Outcome.SUCCESS);
        return saved;
    }

    /**
     * Records a decision on a task.
     *
     * @throws NgelpException with {@link ErrorCode#SEPARATION_OF_DUTIES_VIOLATION} when the actor
     *                         prepared the action or already decided an earlier stage of the chain
     */
    @Transactional
    public ApprovalTask decide(UUID taskId, ApprovalDecisionType decision, String reason) {
        ApprovalTask task = repository.findById(taskId)
                .orElseThrow(() -> NgelpException.notFound("Approval task not found"));
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPROVAL_DECIDE);

        // Institution authority: only the institution that exercises the decision may record it.
        if (actor.institutionId() == null || !task.getInstitutionId().equals(actor.institutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the institution responsible for this decision may record it");
        }
        authorizationService.assertInstitutionAccess(task.getInstitutionId(), actor);

        if (task.isTerminal()) {
            throw NgelpException.invalidTransition(
                    "Approval task is already " + task.getStatus() + " and cannot be decided again");
        }
        if (task.getRequiredRole() != null && !actor.hasRole(task.getRequiredRole())) {
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION,
                    "Role " + task.getRequiredRole() + " is required for the " + task.getStage() + " stage");
        }
        enforceSeparationOfDuties(task, actor);

        task.setDecision(decision);
        task.setDecisionReason(reason);
        task.setDecidedByUserId(actor.subject());
        task.setDecidedAt(Instant.now());
        task.setStatus(statusFor(decision));
        ApprovalTask saved = repository.save(task);

        String action = decision == ApprovalDecisionType.APPROVE ? AuditActions.APPROVAL_DECISION_RECORDED
                : AuditActions.APPROVAL_REJECTED;
        auditService.record(action, "APPROVAL_TASK", task.getId(), task.getReference(), task.getInstitutionId(),
                task.getRuleVersion(), Outcome.SUCCESS);
        return saved;
    }

    private void enforceSeparationOfDuties(ApprovalTask task, AuthenticatedActor actor) {
        if (actor.subject().equals(task.getPreparedByUserId())) {
            auditService.record(AuditActions.APPROVAL_SEPARATION_OF_DUTIES_ENFORCED, task.getObjectType(),
                    task.getObjectId(), task.getObjectReference(), task.getInstitutionId(), task.getRuleVersion(),
                    Outcome.DENIED);
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION,
                    "The user who prepared this action may not check or approve it");
        }
        List<ApprovalTask> chain = repository.findByObjectTypeAndObjectIdOrderByCreatedAtAsc(task.getObjectType(),
                task.getObjectId());
        boolean decidedEarlierStage = chain.stream()
                .anyMatch(other -> other.getTaskType() == task.getTaskType() && other.getStage().ordinal() < task
                        .getStage().ordinal() && actor.subject().equals(other.getDecidedByUserId()));
        if (decidedEarlierStage) {
            auditService.record(AuditActions.APPROVAL_SEPARATION_OF_DUTIES_ENFORCED, task.getObjectType(),
                    task.getObjectId(), task.getObjectReference(), task.getInstitutionId(), task.getRuleVersion(),
                    Outcome.DENIED);
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION,
                    "A user who decided an earlier stage may not decide a later stage of the same action");
        }
    }

    private static ApprovalTaskStatus statusFor(ApprovalDecisionType decision) {
        return switch (decision) {
            case APPROVE -> ApprovalTaskStatus.APPROVED;
            case REJECT -> ApprovalTaskStatus.REJECTED;
            case RETURN_FOR_CORRECTION -> ApprovalTaskStatus.RETURNED;
            case WITHDRAW -> ApprovalTaskStatus.CANCELLED;
        };
    }

    @Transactional(readOnly = true)
    public List<ApprovalTask> chain(String objectType, UUID objectId) {
        return repository.findByObjectTypeAndObjectIdOrderByCreatedAtAsc(objectType, String.valueOf(objectId));
    }

    @Transactional(readOnly = true)
    public List<ApprovalTask> openTasksFor(UUID institutionId, ApprovalTaskType taskType,
            ApprovalTaskStatus status) {
        return repository.findAllByTenant(institutionId, (root, query, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>(3);
            predicates.add(cb.equal(root.get("status"), status == null ? ApprovalTaskStatus.PENDING : status));
            if (taskType != null) {
                predicates.add(cb.equal(root.get("taskType"), taskType));
            }
            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        });
    }
}