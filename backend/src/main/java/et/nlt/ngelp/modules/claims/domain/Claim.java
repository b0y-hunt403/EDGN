package et.nlt.ngelp.modules.claims.domain;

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
 * Demand/claim against a registered guarantee instrument (SRS 4.9, 10.6).
 *
 * <p>Tenant ownership is the beneficiary institution that presents the demand. The responsible issuer
 * is recorded separately and remains the only party that may examine and decide the claim. NGELP
 * never executes payment; it records issuer-reported payment and settlement status.
 */
@Entity
@Table(name = "claim", indexes = {
        @Index(name = "ux_claim_reference", columnList = "reference", unique = true),
        @Index(name = "ix_claim_beneficiary", columnList = "institution_id"),
        @Index(name = "ix_claim_guarantee", columnList = "guarantee_id"),
        @Index(name = "ix_claim_issuer", columnList = "issuer_institution_id"),
        @Index(name = "ix_claim_status", columnList = "status")
})
public class Claim extends TenantEntity {

    @Column(name = "reference", nullable = false, length = 60)
    private String reference;

    @Column(name = "guarantee_id", nullable = false)
    private UUID guaranteeId;

    @Column(name = "guarantee_reference", nullable = false, length = 60)
    private String guaranteeReference;

    /** The specific instrument version the demand is presented against. */
    @Column(name = "guarantee_version_number", nullable = false)
    private Integer guaranteeVersionNumber;

    @Column(name = "issuer_institution_id", nullable = false)
    private UUID issuerInstitutionId;

    @Column(name = "beneficiary_name", nullable = false, length = 250)
    private String beneficiaryName;

    @Column(name = "applicant_name", length = 250)
    private String applicantName;

    @Column(name = "amount", nullable = false, precision = 19, scale = 4)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency;

    @Column(name = "reason", nullable = false, length = 2000)
    private String reason;

    @Column(name = "partial", nullable = false)
    private boolean partial;

    @Column(name = "presentation_deadline")
    private Instant presentationDeadline;

    @Column(name = "presented_at")
    private Instant presentedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ClaimStatus status = ClaimStatus.SUBMITTED;

    @Column(name = "assigned_user_id", length = 160)
    private String assignedUserId;

    @Column(name = "due_at")
    private Instant dueAt;

    @Column(name = "decision", length = 40)
    private String decision;

    @Column(name = "decision_reason", length = 2000)
    private String decisionReason;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "decided_by", length = 160)
    private String decidedBy;

    @Column(name = "approved_amount", precision = 19, scale = 4)
    private BigDecimal approvedAmount;

    @Column(name = "rejected_amount", precision = 19, scale = 4)
    private BigDecimal rejectedAmount;

    @Column(name = "payment_reference", length = 160)
    private String paymentReference;

    @Column(name = "payment_status", length = 30)
    private String paymentStatus;

    @Column(name = "settled_amount", precision = 19, scale = 4)
    private BigDecimal settledAmount;

    @Column(name = "settlement_status_date")
    private Instant settlementStatusDate;

    @Column(name = "exception_reason", length = 1000)
    private String exceptionReason;

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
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

    public Integer getGuaranteeVersionNumber() {
        return guaranteeVersionNumber;
    }

    public void setGuaranteeVersionNumber(Integer guaranteeVersionNumber) {
        this.guaranteeVersionNumber = guaranteeVersionNumber;
    }

    public UUID getIssuerInstitutionId() {
        return issuerInstitutionId;
    }

    public void setIssuerInstitutionId(UUID issuerInstitutionId) {
        this.issuerInstitutionId = issuerInstitutionId;
    }

    public String getBeneficiaryName() {
        return beneficiaryName;
    }

    public void setBeneficiaryName(String beneficiaryName) {
        this.beneficiaryName = beneficiaryName;
    }

    public String getApplicantName() {
        return applicantName;
    }

    public void setApplicantName(String applicantName) {
        this.applicantName = applicantName;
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

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public boolean isPartial() {
        return partial;
    }

    public void setPartial(boolean partial) {
        this.partial = partial;
    }

    public Instant getPresentationDeadline() {
        return presentationDeadline;
    }

    public void setPresentationDeadline(Instant presentationDeadline) {
        this.presentationDeadline = presentationDeadline;
    }

    public Instant getPresentedAt() {
        return presentedAt;
    }

    public void setPresentedAt(Instant presentedAt) {
        this.presentedAt = presentedAt;
    }

    public ClaimStatus getStatus() {
        return status;
    }

    public void setStatus(ClaimStatus status) {
        this.status = status;
    }

    public String getAssignedUserId() {
        return assignedUserId;
    }

    public void setAssignedUserId(String assignedUserId) {
        this.assignedUserId = assignedUserId;
    }

    public Instant getDueAt() {
        return dueAt;
    }

    public void setDueAt(Instant dueAt) {
        this.dueAt = dueAt;
    }

    public String getDecision() {
        return decision;
    }

    public void setDecision(String decision) {
        this.decision = decision;
    }

    public String getDecisionReason() {
        return decisionReason;
    }

    public void setDecisionReason(String decisionReason) {
        this.decisionReason = decisionReason;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public void setDecidedAt(Instant decidedAt) {
        this.decidedAt = decidedAt;
    }

    public String getDecidedBy() {
        return decidedBy;
    }

    public void setDecidedBy(String decidedBy) {
        this.decidedBy = decidedBy;
    }

    public BigDecimal getApprovedAmount() {
        return approvedAmount;
    }

    public void setApprovedAmount(BigDecimal approvedAmount) {
        this.approvedAmount = approvedAmount;
    }

    public BigDecimal getRejectedAmount() {
        return rejectedAmount;
    }

    public void setRejectedAmount(BigDecimal rejectedAmount) {
        this.rejectedAmount = rejectedAmount;
    }

    public String getPaymentReference() {
        return paymentReference;
    }

    public void setPaymentReference(String paymentReference) {
        this.paymentReference = paymentReference;
    }

    public String getPaymentStatus() {
        return paymentStatus;
    }

    public void setPaymentStatus(String paymentStatus) {
        this.paymentStatus = paymentStatus;
    }

    public BigDecimal getSettledAmount() {
        return settledAmount;
    }

    public void setSettledAmount(BigDecimal settledAmount) {
        this.settledAmount = settledAmount;
    }

    public Instant getSettlementStatusDate() {
        return settlementStatusDate;
    }

    public void setSettlementStatusDate(Instant settlementStatusDate) {
        this.settlementStatusDate = settlementStatusDate;
    }

    public String getExceptionReason() {
        return exceptionReason;
    }

    public void setExceptionReason(String exceptionReason) {
        this.exceptionReason = exceptionReason;
    }
}