package et.nlt.ngelp.modules.disputes.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.ImmutableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Append-only dispute decision record (SRS 4.20 FR-DR-009/FR-DR-010). The original decision is never
 * modified; an appeal creates a new linked record.
 */
@Entity
@Table(name = "dispute_decision", indexes = {
        @Index(name = "ix_dispute_decision_case", columnList = "dispute_case_id"),
        @Index(name = "ix_dispute_decision_institution", columnList = "institution_id")
})
public class DisputeDecision extends ImmutableEntity {

    @Column(name = "dispute_case_id", nullable = false)
    private UUID disputeCaseId;

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "case_number", nullable = false, length = 40)
    private String caseNumber;

    @Column(name = "decision", nullable = false, length = 60)
    private String decision;

    @Column(name = "reason", nullable = false, length = 2000)
    private String reason;

    @Column(name = "applicable_policy", length = 250)
    private String applicablePolicy;

    @Column(name = "responsible_party", length = 250)
    private String responsibleParty;

    @Column(name = "required_action", length = 1000)
    private String requiredAction;

    @Column(name = "amount_affected", precision = 19, scale = 4)
    private java.math.BigDecimal amountAffected;

    @Column(name = "decided_by", length = 160, nullable = false)
    private String decidedBy;

    @Column(name = "decided_at", nullable = false)
    private Instant decidedAt;

    @Column(name = "is_final", nullable = false)
    private boolean finalDecision;

    @Column(name = "supersedes_decision_id")
    private UUID supersedesDecisionId;

    @Column(name = "evidence_reference", length = 250)
    private String evidenceReference;

    public UUID getDisputeCaseId() {
        return disputeCaseId;
    }

    public void setDisputeCaseId(UUID disputeCaseId) {
        this.disputeCaseId = disputeCaseId;
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public String getCaseNumber() {
        return caseNumber;
    }

    public void setCaseNumber(String caseNumber) {
        this.caseNumber = caseNumber;
    }

    public String getDecision() {
        return decision;
    }

    public void setDecision(String decision) {
        this.decision = decision;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public String getApplicablePolicy() {
        return applicablePolicy;
    }

    public void setApplicablePolicy(String applicablePolicy) {
        this.applicablePolicy = applicablePolicy;
    }

    public String getResponsibleParty() {
        return responsibleParty;
    }

    public void setResponsibleParty(String responsibleParty) {
        this.responsibleParty = responsibleParty;
    }

    public String getRequiredAction() {
        return requiredAction;
    }

    public void setRequiredAction(String requiredAction) {
        this.requiredAction = requiredAction;
    }

    public java.math.BigDecimal getAmountAffected() {
        return amountAffected;
    }

    public void setAmountAffected(java.math.BigDecimal amountAffected) {
        this.amountAffected = amountAffected;
    }

    public String getDecidedBy() {
        return decidedBy;
    }

    public void setDecidedBy(String decidedBy) {
        this.decidedBy = decidedBy;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public void setDecidedAt(Instant decidedAt) {
        this.decidedAt = decidedAt;
    }

    public boolean isFinalDecision() {
        return finalDecision;
    }

    public void setFinalDecision(boolean finalDecision) {
        this.finalDecision = finalDecision;
    }

    public UUID getSupersedesDecisionId() {
        return supersedesDecisionId;
    }

    public void setSupersedesDecisionId(UUID supersedesDecisionId) {
        this.supersedesDecisionId = supersedesDecisionId;
    }

    public String getEvidenceReference() {
        return evidenceReference;
    }

    public void setEvidenceReference(String evidenceReference) {
        this.evidenceReference = evidenceReference;
    }
}