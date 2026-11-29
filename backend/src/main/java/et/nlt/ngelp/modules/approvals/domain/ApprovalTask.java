package et.nlt.ngelp.modules.approvals.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.TenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * One decision step of a maker-checker-approver chain (SRS 3.7, 10.9).
 *
 * <p>The owning institution is the institution whose authority the decision exercises - normally the
 * responsible issuer. The object being decided is referenced by type/id/reference so a single task
 * table can serve applications, issuance, amendments, claims and disputes without duplicating the
 * workflow logic.
 */
@Entity
@Table(name = "approval_task", indexes = {
        @Index(name = "ix_approval_task_institution", columnList = "institution_id"),
        @Index(name = "ix_approval_task_object", columnList = "object_type,object_id"),
        @Index(name = "ix_approval_task_status", columnList = "status"),
        @Index(name = "ix_approval_task_stage", columnList = "stage"),
        @Index(name = "ix_approval_task_assigned", columnList = "assigned_user_id")
})
public class ApprovalTask extends TenantEntity {

    @Column(name = "reference", nullable = false, length = 60, unique = true)
    private String reference;

    @Enumerated(EnumType.STRING)
    @Column(name = "task_type", nullable = false, length = 40)
    private ApprovalTaskType taskType;

    @Enumerated(EnumType.STRING)
    @Column(name = "stage", nullable = false, length = 20)
    private ApprovalStage stage;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private ApprovalTaskStatus status = ApprovalTaskStatus.PENDING;

    @Column(name = "object_type", nullable = false, length = 60)
    private String objectType;

    @Column(name = "object_id", nullable = false, length = 64)
    private String objectId;

    @Column(name = "object_reference", length = 80)
    private String objectReference;

    /** User that prepared the action. The preparer may never check or approve the same chain. */
    @Column(name = "prepared_by_user_id", length = 160)
    private String preparedByUserId;

    /** Institutional user that prepared the action (stable platform user id). */
    @Column(name = "prepared_by_platform_user_id")
    private UUID preparedByPlatformUserId;

    @Column(name = "assigned_user_id", length = 160)
    private String assignedUserId;

    @Column(name = "required_role", length = 60)
    private String requiredRole;

    @Column(name = "amount", precision = 19, scale = 4)
    private BigDecimal amount;

    @Column(name = "currency", length = 3)
    private String currency;

    @Column(name = "rule_version", length = 80)
    private String ruleVersion;

    @Column(name = "due_at")
    private Instant dueAt;

    @Column(name = "decided_by_user_id", length = 160)
    private String decidedByUserId;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "decision", length = 30)
    private ApprovalDecisionType decision;

    @Column(name = "decision_reason", length = 1000)
    private String decisionReason;

    @Column(name = "previous_task_id")
    private UUID previousTaskId;

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }

    public ApprovalTaskType getTaskType() {
        return taskType;
    }

    public void setTaskType(ApprovalTaskType taskType) {
        this.taskType = taskType;
    }

    public ApprovalStage getStage() {
        return stage;
    }

    public void setStage(ApprovalStage stage) {
        this.stage = stage;
    }

    public ApprovalTaskStatus getStatus() {
        return status;
    }

    public void setStatus(ApprovalTaskStatus status) {
        this.status = status;
    }

    public String getObjectType() {
        return objectType;
    }

    public void setObjectType(String objectType) {
        this.objectType = objectType;
    }

    public String getObjectId() {
        return objectId;
    }

    public void setObjectId(String objectId) {
        this.objectId = objectId;
    }

    public String getObjectReference() {
        return objectReference;
    }

    public void setObjectReference(String objectReference) {
        this.objectReference = objectReference;
    }

    public String getPreparedByUserId() {
        return preparedByUserId;
    }

    public void setPreparedByUserId(String preparedByUserId) {
        this.preparedByUserId = preparedByUserId;
    }

    public UUID getPreparedByPlatformUserId() {
        return preparedByPlatformUserId;
    }

    public void setPreparedByPlatformUserId(UUID preparedByPlatformUserId) {
        this.preparedByPlatformUserId = preparedByPlatformUserId;
    }

    public String getAssignedUserId() {
        return assignedUserId;
    }

    public void setAssignedUserId(String assignedUserId) {
        this.assignedUserId = assignedUserId;
    }

    public String getRequiredRole() {
        return requiredRole;
    }

    public void setRequiredRole(String requiredRole) {
        this.requiredRole = requiredRole;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(BigDecimal amount) {
        this.amount = amount;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public String getRuleVersion() {
        return ruleVersion;
    }

    public void setRuleVersion(String ruleVersion) {
        this.ruleVersion = ruleVersion;
    }

    public Instant getDueAt() {
        return dueAt;
    }

    public void setDueAt(Instant dueAt) {
        this.dueAt = dueAt;
    }

    public String getDecidedByUserId() {
        return decidedByUserId;
    }

    public void setDecidedByUserId(String decidedByUserId) {
        this.decidedByUserId = decidedByUserId;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public void setDecidedAt(Instant decidedAt) {
        this.decidedAt = decidedAt;
    }

    public ApprovalDecisionType getDecision() {
        return decision;
    }

    public void setDecision(ApprovalDecisionType decision) {
        this.decision = decision;
    }

    public String getDecisionReason() {
        return decisionReason;
    }

    public void setDecisionReason(String decisionReason) {
        this.decisionReason = decisionReason;
    }

    public UUID getPreviousTaskId() {
        return previousTaskId;
    }

    public void setPreviousTaskId(UUID previousTaskId) {
        this.previousTaskId = previousTaskId;
    }

    public boolean isTerminal() {
        return status == ApprovalTaskStatus.APPROVED || status == ApprovalTaskStatus.REJECTED
                || status == ApprovalTaskStatus.CANCELLED;
    }
}