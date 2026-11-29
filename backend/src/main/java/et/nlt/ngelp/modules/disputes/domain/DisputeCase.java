package et.nlt.ngelp.modules.disputes.domain;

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
 * Guarantee-linked dispute case (SRS 4.20, 7.1.2).
 *
 * <p>Tenant ownership is the institution that owns the case file. The linked guarantee, claim,
 * contract and procurement references are recorded for traceability only; a dispute never mutates
 * those authoritative records.
 */
@Entity
@Table(name = "dispute_case", indexes = {
        @Index(name = "ux_dispute_case_reference", columnList = "case_number", unique = true),
        @Index(name = "ix_dispute_institution", columnList = "institution_id"),
        @Index(name = "ix_dispute_guarantee", columnList = "guarantee_id"),
        @Index(name = "ix_dispute_status", columnList = "status")
})
public class DisputeCase extends TenantEntity {

    @Column(name = "case_number", nullable = false, length = 40)
    private String caseNumber;

    @Column(name = "case_type", nullable = false, length = 60)
    private String caseType;

    @Column(name = "subject", nullable = false, length = 300)
    private String subject;

    @Column(name = "description", length = 4000)
    private String description;

    @Column(name = "guarantee_id")
    private UUID guaranteeId;

    @Column(name = "guarantee_reference", length = 60)
    private String guaranteeReference;

    @Column(name = "claim_reference", length = 60)
    private String claimReference;

    @Column(name = "contract_reference", length = 120)
    private String contractReference;

    @Column(name = "procurement_reference", length = 120)
    private String procurementReference;

    @Column(name = "applicant_name", length = 250)
    private String applicantName;

    @Column(name = "beneficiary_name", length = 250)
    private String beneficiaryName;

    @Column(name = "counterparty_institution_id")
    private UUID counterpartyInstitutionId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private DisputeStatus status = DisputeStatus.SUBMITTED;

    @Column(name = "priority", nullable = false, length = 20)
    private String priority = "NORMAL";

    @Column(name = "initiated_by", length = 160)
    private String initiatedBy;

    @Column(name = "assigned_user_id", length = 160)
    private String assignedUserId;

    @Column(name = "sla_due_at")
    private Instant slaDueAt;

    @Column(name = "opened_at", nullable = false)
    private Instant openedAt = Instant.now();

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "guarantee_amount", precision = 19, scale = 4)
    private BigDecimal guaranteeAmount;

    @Column(name = "claimed_amount", precision = 19, scale = 4)
    private BigDecimal claimedAmount;

    @Column(name = "settled_amount", precision = 19, scale = 4)
    private BigDecimal settledAmount;

    @Column(name = "rejected_amount", precision = 19, scale = 4)
    private BigDecimal rejectedAmount;

    @Column(name = "outstanding_amount", precision = 19, scale = 4)
    private BigDecimal outstandingAmount;

    @Column(name = "decision_reference", length = 160)
    private String decisionReference;

    @Column(name = "evidence_count", nullable = false)
    private int evidenceCount;

    public String getCaseNumber() {
        return caseNumber;
    }

    public void setCaseNumber(String caseNumber) {
        this.caseNumber = caseNumber;
    }

    public String getCaseType() {
        return caseType;
    }

    public void setCaseType(String caseType) {
        this.caseType = caseType;
    }

    public String getSubject() {
        return subject;
    }

    public void setSubject(String subject) {
        this.subject = subject;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public UUID getGuaranteeId() {
        return guaranteeId;
    }

    public void setGuaranteeId(UUID guaranteeId) {
        this.guaranteeId = guaranteeId;
    }

    public String getGuaranteeReference() {
        return guaranteeReference;
    }

    public void setGuaranteeReference(String guaranteeReference) {
        this.guaranteeReference = guaranteeReference;
    }

    public String getClaimReference() {
        return claimReference;
    }

    public void setClaimReference(String claimReference) {
        this.claimReference = claimReference;
    }

    public String getContractReference() {
        return contractReference;
    }

    public void setContractReference(String contractReference) {
        this.contractReference = contractReference;
    }

    public String getProcurementReference() {
        return procurementReference;
    }

    public void setProcurementReference(String procurementReference) {
        this.procurementReference = procurementReference;
    }

    public String getApplicantName() {
        return applicantName;
    }

    public void setApplicantName(String applicantName) {
        this.applicantName = applicantName;
    }

    public String getBeneficiaryName() {
        return beneficiaryName;
    }

    public void setBeneficiaryName(String beneficiaryName) {
        this.beneficiaryName = beneficiaryName;
    }

    public UUID getCounterpartyInstitutionId() {
        return counterpartyInstitutionId;
    }

    public void setCounterpartyInstitutionId(UUID counterpartyInstitutionId) {
        this.counterpartyInstitutionId = counterpartyInstitutionId;
    }

    public DisputeStatus getStatus() {
        return status;
    }

    public void setStatus(DisputeStatus status) {
        this.status = status;
    }

    public String getPriority() {
        return priority;
    }

    public void setPriority(String priority) {
        this.priority = priority;
    }

    public String getInitiatedBy() {
        return initiatedBy;
    }

    public void setInitiatedBy(String initiatedBy) {
        this.initiatedBy = initiatedBy;
    }

    public String getAssignedUserId() {
        return assignedUserId;
    }

    public void setAssignedUserId(String assignedUserId) {
        this.assignedUserId = assignedUserId;
    }

    public Instant getSlaDueAt() {
        return slaDueAt;
    }

    public void setSlaDueAt(Instant slaDueAt) {
        this.slaDueAt = slaDueAt;
    }

    public Instant getOpenedAt() {
        return openedAt;
    }

    public void setOpenedAt(Instant openedAt) {
        this.openedAt = openedAt;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public void setClosedAt(Instant closedAt) {
        this.closedAt = closedAt;
    }

    public BigDecimal getGuaranteeAmount() {
        return guaranteeAmount;
    }

    public void setGuaranteeAmount(BigDecimal guaranteeAmount) {
        this.guaranteeAmount = guaranteeAmount;
    }

    public BigDecimal getClaimedAmount() {
        return claimedAmount;
    }

    public void setClaimedAmount(BigDecimal claimedAmount) {
        this.claimedAmount = claimedAmount;
    }

    public BigDecimal getSettledAmount() {
        return settledAmount;
    }

    public void setSettledAmount(BigDecimal settledAmount) {
        this.settledAmount = settledAmount;
    }

    public BigDecimal getRejectedAmount() {
        return rejectedAmount;
    }

    public void setRejectedAmount(BigDecimal rejectedAmount) {
        this.rejectedAmount = rejectedAmount;
    }

    public BigDecimal getOutstandingAmount() {
        return outstandingAmount;
    }

    public void setOutstandingAmount(BigDecimal outstandingAmount) {
        this.outstandingAmount = outstandingAmount;
    }

    public String getDecisionReference() {
        return decisionReference;
    }

    public void setDecisionReference(String decisionReference) {
        this.decisionReference = decisionReference;
    }

    public int getEvidenceCount() {
        return evidenceCount;
    }

    public void setEvidenceCount(int evidenceCount) {
        this.evidenceCount = evidenceCount;
    }
}