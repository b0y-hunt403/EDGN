package et.nlt.ngelp.modules.applications.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.TenantEntity;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Guarantee application (SRS 4.4).
 *
 * <p>Tenant ownership ({@code institution_id}) is the submitting applicant organization. The
 * responsible issuer is recorded separately in {@code issuer_institution_id}; both parties - and
 * only those parties, plus authorized platform/oversight identities - may read the record.
 */
@Entity
@Table(name = "guarantee_application", indexes = {
        @Index(name = "ux_application_reference", columnList = "reference", unique = true),
        @Index(name = "ix_application_institution", columnList = "institution_id"),
        @Index(name = "ix_application_issuer", columnList = "issuer_institution_id"),
        @Index(name = "ix_application_status", columnList = "status"),
        @Index(name = "ix_application_submitted", columnList = "submitted_at")
})
public class GuaranteeApplication extends TenantEntity {

    @Column(name = "reference", nullable = false, length = 60)
    private String reference;

    @Column(name = "applicant_name", nullable = false, length = 250)
    private String applicantName;

    @Column(name = "applicant_registration_number", length = 80)
    private String applicantRegistrationNumber;

    @Column(name = "beneficiary_institution_id")
    private UUID beneficiaryInstitutionId;

    @Column(name = "beneficiary_name", nullable = false, length = 250)
    private String beneficiaryName;

    @Column(name = "beneficiary_registration_number", length = 80)
    private String beneficiaryRegistrationNumber;

    @Column(name = "beneficiary_contact_name", length = 200)
    private String beneficiaryContactName;

    @Column(name = "beneficiary_contact_email", length = 254)
    private String beneficiaryContactEmail;

    @Column(name = "issuer_institution_id", nullable = false)
    private UUID issuerInstitutionId;

    @Column(name = "issuer_branch_code", length = 60)
    private String issuerBranchCode;

    @Column(name = "product_id", nullable = false)
    private UUID productId;

    @Column(name = "product_code", nullable = false, length = 60)
    private String productCode;

    @Column(name = "product_version_id", nullable = false)
    private UUID productVersionId;

    @Column(name = "product_version_label", nullable = false, length = 20)
    private String productVersionLabel;

    @Enumerated(EnumType.STRING)
    @Column(name = "guarantee_type", nullable = false, length = 40)
    private GuaranteeType guaranteeType;

    @Column(name = "amount", nullable = false, precision = 19, scale = 4)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency;

    @Column(name = "contract_reference", length = 120)
    private String contractReference;

    @Column(name = "contract_title", length = 300)
    private String contractTitle;

    @Column(name = "contract_value", precision = 19, scale = 4)
    private BigDecimal contractValue;

    @Column(name = "tender_reference", length = 120)
    private String tenderReference;

    @Column(name = "procurement_reference", length = 120)
    private String procurementReference;

    @Column(name = "purpose", length = 1000)
    private String purpose;

    @Column(name = "requested_effective_date", nullable = false)
    private LocalDate requestedEffectiveDate;

    @Column(name = "requested_expiry_date", nullable = false)
    private LocalDate requestedExpiryDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ApplicationStatus status = ApplicationStatus.DRAFT;

    @Column(name = "priority", nullable = false, length = 20)
    private String priority = "NORMAL";

    @Column(name = "assigned_user_id", length = 160)
    private String assignedUserId;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "issuer_acknowledged_at")
    private Instant issuerAcknowledgedAt;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "issuer_decision_reference", length = 160)
    private String issuerDecisionReference;

    @Column(name = "decision_reason", length = 1000)
    private String decisionReason;

    /** Versioned validation outcome recorded at submission (SRS 4.4). */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "validation_outcome", columnDefinition = "jsonb")
    private String validationOutcome;

    @Column(name = "validation_rule_version", length = 80)
    private String validationRuleVersion;

    @Column(name = "sla_due_at")
    private Instant slaDueAt;

    /** Configurable duplicate-prevention identifier supplied by the applicant/beneficiary. */
    @Column(name = "external_reference", length = 160)
    private String externalReference;

    @Column(name = "eligibility_check_id")
    private UUID eligibilityCheckId;

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }

    public String getApplicantName() {
        return applicantName;
    }

    public void setApplicantName(String applicantName) {
        this.applicantName = applicantName;
    }

    public String getApplicantRegistrationNumber() {
        return applicantRegistrationNumber;
    }

    public void setApplicantRegistrationNumber(String applicantRegistrationNumber) {
        this.applicantRegistrationNumber = applicantRegistrationNumber;
    }

    public UUID getBeneficiaryInstitutionId() {
        return beneficiaryInstitutionId;
    }

    public void setBeneficiaryInstitutionId(UUID beneficiaryInstitutionId) {
        this.beneficiaryInstitutionId = beneficiaryInstitutionId;
    }

    public String getBeneficiaryName() {
        return beneficiaryName;
    }

    public void setBeneficiaryName(String beneficiaryName) {
        this.beneficiaryName = beneficiaryName;
    }

    public String getBeneficiaryRegistrationNumber() {
        return beneficiaryRegistrationNumber;
    }

    public void setBeneficiaryRegistrationNumber(String beneficiaryRegistrationNumber) {
        this.beneficiaryRegistrationNumber = beneficiaryRegistrationNumber;
    }

    public String getBeneficiaryContactName() {
        return beneficiaryContactName;
    }

    public void setBeneficiaryContactName(String beneficiaryContactName) {
        this.beneficiaryContactName = beneficiaryContactName;
    }

    public String getBeneficiaryContactEmail() {
        return beneficiaryContactEmail;
    }

    public void setBeneficiaryContactEmail(String beneficiaryContactEmail) {
        this.beneficiaryContactEmail = beneficiaryContactEmail;
    }

    public UUID getIssuerInstitutionId() {
        return issuerInstitutionId;
    }

    public void setIssuerInstitutionId(UUID issuerInstitutionId) {
        this.issuerInstitutionId = issuerInstitutionId;
    }

    public String getIssuerBranchCode() {
        return issuerBranchCode;
    }

    public void setIssuerBranchCode(String issuerBranchCode) {
        this.issuerBranchCode = issuerBranchCode;
    }

    public UUID getProductId() {
        return productId;
    }

    public void setProductId(UUID productId) {
        this.productId = productId;
    }

    public String getProductCode() {
        return productCode;
    }

    public void setProductCode(String productCode) {
        this.productCode = productCode;
    }

    public UUID getProductVersionId() {
        return productVersionId;
    }

    public void setProductVersionId(UUID productVersionId) {
        this.productVersionId = productVersionId;
    }

    public String getProductVersionLabel() {
        return productVersionLabel;
    }

    public void setProductVersionLabel(String productVersionLabel) {
        this.productVersionLabel = productVersionLabel;
    }

    public GuaranteeType getGuaranteeType() {
        return guaranteeType;
    }

    public void setGuaranteeType(GuaranteeType guaranteeType) {
        this.guaranteeType = guaranteeType;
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

    public String getContractReference() {
        return contractReference;
    }

    public void setContractReference(String contractReference) {
        this.contractReference = contractReference;
    }

    public String getContractTitle() {
        return contractTitle;
    }

    public void setContractTitle(String contractTitle) {
        this.contractTitle = contractTitle;
    }

    public BigDecimal getContractValue() {
        return contractValue;
    }

    public void setContractValue(BigDecimal contractValue) {
        this.contractValue = contractValue;
    }

    public String getTenderReference() {
        return tenderReference;
    }

    public void setTenderReference(String tenderReference) {
        this.tenderReference = tenderReference;
    }

    public String getProcurementReference() {
        return procurementReference;
    }

    public void setProcurementReference(String procurementReference) {
        this.procurementReference = procurementReference;
    }

    public String getPurpose() {
        return purpose;
    }

    public void setPurpose(String purpose) {
        this.purpose = purpose;
    }

    public LocalDate getRequestedEffectiveDate() {
        return requestedEffectiveDate;
    }

    public void setRequestedEffectiveDate(LocalDate requestedEffectiveDate) {
        this.requestedEffectiveDate = requestedEffectiveDate;
    }

    public LocalDate getRequestedExpiryDate() {
        return requestedExpiryDate;
    }

    public void setRequestedExpiryDate(LocalDate requestedExpiryDate) {
        this.requestedExpiryDate = requestedExpiryDate;
    }

    public ApplicationStatus getStatus() {
        return status;
    }

    public void setStatus(ApplicationStatus status) {
        this.status = status;
    }

    public String getPriority() {
        return priority;
    }

    public void setPriority(String priority) {
        this.priority = priority;
    }

    public String getAssignedUserId() {
        return assignedUserId;
    }

    public void setAssignedUserId(String assignedUserId) {
        this.assignedUserId = assignedUserId;
    }

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(Instant submittedAt) {
        this.submittedAt = submittedAt;
    }

    public Instant getIssuerAcknowledgedAt() {
        return issuerAcknowledgedAt;
    }

    public void setIssuerAcknowledgedAt(Instant issuerAcknowledgedAt) {
        this.issuerAcknowledgedAt = issuerAcknowledgedAt;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public void setDecidedAt(Instant decidedAt) {
        this.decidedAt = decidedAt;
    }

    public String getIssuerDecisionReference() {
        return issuerDecisionReference;
    }

    public void setIssuerDecisionReference(String issuerDecisionReference) {
        this.issuerDecisionReference = issuerDecisionReference;
    }

    public String getDecisionReason() {
        return decisionReason;
    }

    public void setDecisionReason(String decisionReason) {
        this.decisionReason = decisionReason;
    }

    public String getValidationOutcome() {
        return validationOutcome;
    }

    public void setValidationOutcome(String validationOutcome) {
        this.validationOutcome = validationOutcome;
    }

    public String getValidationRuleVersion() {
        return validationRuleVersion;
    }

    public void setValidationRuleVersion(String validationRuleVersion) {
        this.validationRuleVersion = validationRuleVersion;
    }

    public Instant getSlaDueAt() {
        return slaDueAt;
    }

    public void setSlaDueAt(Instant slaDueAt) {
        this.slaDueAt = slaDueAt;
    }

    public String getExternalReference() {
        return externalReference;
    }

    public void setExternalReference(String externalReference) {
        this.externalReference = externalReference;
    }

    public UUID getEligibilityCheckId() {
        return eligibilityCheckId;
    }

    public void setEligibilityCheckId(UUID eligibilityCheckId) {
        this.eligibilityCheckId = eligibilityCheckId;
    }
}