package et.nlt.ngelp.modules.registry.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.TenantEntity;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Structured digital guarantee record (SRS 7.1.1) - the authoritative platform object. Generated
 * documents are signed representations bound to this record and never replace it.
 *
 * <p>Tenant ownership is the issuing institution. Applicant and beneficiary institutions are recorded
 * separately and constitute the only other parties with access, plus authorized platform/oversight
 * identities.
 */
@Entity
@Table(name = "guarantee", indexes = {
        @Index(name = "ux_guarantee_reference", columnList = "reference", unique = true),
        @Index(name = "ux_guarantee_verification_code", columnList = "verification_code", unique = true),
        @Index(name = "ix_guarantee_issuer_status", columnList = "institution_id,status"),
        @Index(name = "ix_guarantee_applicant", columnList = "applicant_institution_id"),
        @Index(name = "ix_guarantee_beneficiary", columnList = "beneficiary_institution_id"),
        @Index(name = "ix_guarantee_expiry", columnList = "expiry_date"),
        @Index(name = "ix_guarantee_type", columnList = "guarantee_type")
})
public class Guarantee extends TenantEntity {

    @Column(name = "reference", nullable = false, length = 60)
    private String reference;

    @Column(name = "verification_code", nullable = false, length = 40)
    private String verificationCode;

    @Column(name = "application_id")
    private UUID applicationId;

    @Column(name = "application_reference", length = 60)
    private String applicationReference;

    @Column(name = "issuer_guarantee_number", length = 120)
    private String issuerGuaranteeNumber;

    @Column(name = "applicant_institution_id")
    private UUID applicantInstitutionId;

    @Column(name = "applicant_name", nullable = false, length = 250)
    private String applicantName;

    @Column(name = "beneficiary_institution_id")
    private UUID beneficiaryInstitutionId;

    @Column(name = "beneficiary_name", nullable = false, length = 250)
    private String beneficiaryName;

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

    /** Outstanding (legally effective) amount after issuer-confirmed amendments. */
    @Column(name = "outstanding_amount", nullable = false, precision = 19, scale = 4)
    private BigDecimal outstandingAmount;

    @Column(name = "claimed_amount", precision = 19, scale = 4)
    private BigDecimal claimedAmount;

    @Column(name = "settled_amount", precision = 19, scale = 4)
    private BigDecimal settledAmount;

    @Column(name = "issue_date", nullable = false)
    private LocalDate issueDate;

    @Column(name = "effective_date", nullable = false)
    private LocalDate effectiveDate;

    @Column(name = "expiry_date", nullable = false)
    private LocalDate expiryDate;

    @Column(name = "previous_expiry_date")
    private LocalDate previousExpiryDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "registry_state", nullable = false, length = 20)
    private RegistryState registryState = RegistryState.SUBMITTED;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private GuaranteeStatus status = GuaranteeStatus.ISSUED;

    @Column(name = "contract_reference", length = 120)
    private String contractReference;

    @Column(name = "contract_title", length = 300)
    private String contractTitle;

    @Column(name = "tender_reference", length = 120)
    private String tenderReference;

    @Column(name = "procurement_reference", length = 120)
    private String procurementReference;

    @Column(name = "purpose", length = 1000)
    private String purpose;

    @Column(name = "branch_code", length = 60)
    private String branchCode;

    @Column(name = "issuer_confirmed_at")
    private Instant issuerConfirmedAt;

    @Column(name = "issuer_confirmed_by", length = 160)
    private String issuerConfirmedBy;

    @Column(name = "issuer_confirmation_reference", length = 160)
    private String issuerConfirmationReference;

    @Column(name = "signed_document_id")
    private UUID signedDocumentId;

    @Column(name = "signed_document_checksum", length = 64)
    private String signedDocumentChecksum;

    @Column(name = "signature_status", length = 30)
    private String signatureStatus = "UNVERIFIED";

    @Column(name = "signature_verified_at")
    private Instant signatureVerifiedAt;

    /** Public verification disclosure control: false hides the amount from anonymous verification. */
    @Column(name = "public_amount_visible", nullable = false)
    private boolean publicAmountVisible = true;

    @Column(name = "released_at")
    private Instant releasedAt;

    @Column(name = "release_reference", length = 160)
    private String releaseReference;

    @Column(name = "discharged_at")
    private Instant dischargedAt;

    @Column(name = "discharge_reference", length = 160)
    private String dischargeReference;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "quarantine_reason", length = 500)
    private String quarantineReason;

    @Column(name = "current_version", nullable = false)
    private Integer currentVersion = 1;

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }

    public String getVerificationCode() {
        return verificationCode;
    }

    public void setVerificationCode(String verificationCode) {
        this.verificationCode = verificationCode;
    }

    public UUID getApplicationId() {
        return applicationId;
    }

    public void setApplicationId(UUID applicationId) {
        this.applicationId = applicationId;
    }

    public String getApplicationReference() {
        return applicationReference;
    }

    public void setApplicationReference(String applicationReference) {
        this.applicationReference = applicationReference;
    }

    public String getIssuerGuaranteeNumber() {
        return issuerGuaranteeNumber;
    }

    public void setIssuerGuaranteeNumber(String issuerGuaranteeNumber) {
        this.issuerGuaranteeNumber = issuerGuaranteeNumber;
    }

    public UUID getApplicantInstitutionId() {
        return applicantInstitutionId;
    }

    public void setApplicantInstitutionId(UUID applicantInstitutionId) {
        this.applicantInstitutionId = applicantInstitutionId;
    }

    public String getApplicantName() {
        return applicantName;
    }

    public void setApplicantName(String applicantName) {
        this.applicantName = applicantName;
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

    public BigDecimal getOutstandingAmount() {
        return outstandingAmount;
    }

    public void setOutstandingAmount(BigDecimal outstandingAmount) {
        this.outstandingAmount = outstandingAmount;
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

    public LocalDate getIssueDate() {
        return issueDate;
    }

    public void setIssueDate(LocalDate issueDate) {
        this.issueDate = issueDate;
    }

    public LocalDate getEffectiveDate() {
        return effectiveDate;
    }

    public void setEffectiveDate(LocalDate effectiveDate) {
        this.effectiveDate = effectiveDate;
    }

    public LocalDate getExpiryDate() {
        return expiryDate;
    }

    public void setExpiryDate(LocalDate expiryDate) {
        this.expiryDate = expiryDate;
    }

    public LocalDate getPreviousExpiryDate() {
        return previousExpiryDate;
    }

    public void setPreviousExpiryDate(LocalDate previousExpiryDate) {
        this.previousExpiryDate = previousExpiryDate;
    }

    public RegistryState getRegistryState() {
        return registryState;
    }

    public void setRegistryState(RegistryState registryState) {
        this.registryState = registryState;
    }

    public GuaranteeStatus getStatus() {
        return status;
    }

    public void setStatus(GuaranteeStatus status) {
        this.status = status;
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

    public String getBranchCode() {
        return branchCode;
    }

    public void setBranchCode(String branchCode) {
        this.branchCode = branchCode;
    }

    public Instant getIssuerConfirmedAt() {
        return issuerConfirmedAt;
    }

    public void setIssuerConfirmedAt(Instant issuerConfirmedAt) {
        this.issuerConfirmedAt = issuerConfirmedAt;
    }

    public String getIssuerConfirmedBy() {
        return issuerConfirmedBy;
    }

    public void setIssuerConfirmedBy(String issuerConfirmedBy) {
        this.issuerConfirmedBy = issuerConfirmedBy;
    }

    public String getIssuerConfirmationReference() {
        return issuerConfirmationReference;
    }

    public void setIssuerConfirmationReference(String issuerConfirmationReference) {
        this.issuerConfirmationReference = issuerConfirmationReference;
    }

    public UUID getSignedDocumentId() {
        return signedDocumentId;
    }

    public void setSignedDocumentId(UUID signedDocumentId) {
        this.signedDocumentId = signedDocumentId;
    }

    public String getSignedDocumentChecksum() {
        return signedDocumentChecksum;
    }

    public void setSignedDocumentChecksum(String signedDocumentChecksum) {
        this.signedDocumentChecksum = signedDocumentChecksum;
    }

    public String getSignatureStatus() {
        return signatureStatus;
    }

    public void setSignatureStatus(String signatureStatus) {
        this.signatureStatus = signatureStatus;
    }

    public Instant getSignatureVerifiedAt() {
        return signatureVerifiedAt;
    }

    public void setSignatureVerifiedAt(Instant signatureVerifiedAt) {
        this.signatureVerifiedAt = signatureVerifiedAt;
    }

    public boolean isPublicAmountVisible() {
        return publicAmountVisible;
    }

    public void setPublicAmountVisible(boolean publicAmountVisible) {
        this.publicAmountVisible = publicAmountVisible;
    }

    public Instant getReleasedAt() {
        return releasedAt;
    }

    public void setReleasedAt(Instant releasedAt) {
        this.releasedAt = releasedAt;
    }

    public String getReleaseReference() {
        return releaseReference;
    }

    public void setReleaseReference(String releaseReference) {
        this.releaseReference = releaseReference;
    }

    public Instant getDischargedAt() {
        return dischargedAt;
    }

    public void setDischargedAt(Instant dischargedAt) {
        this.dischargedAt = dischargedAt;
    }

    public String getDischargeReference() {
        return dischargeReference;
    }

    public void setDischargeReference(String dischargeReference) {
        this.dischargeReference = dischargeReference;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public void setClosedAt(Instant closedAt) {
        this.closedAt = closedAt;
    }

    public String getQuarantineReason() {
        return quarantineReason;
    }

    public void setQuarantineReason(String quarantineReason) {
        this.quarantineReason = quarantineReason;
    }

    public Integer getCurrentVersion() {
        return currentVersion;
    }

    public void setCurrentVersion(Integer currentVersion) {
        this.currentVersion = currentVersion;
    }
}