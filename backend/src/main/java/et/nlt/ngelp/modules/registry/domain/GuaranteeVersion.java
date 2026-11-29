package et.nlt.ngelp.modules.registry.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.ImmutableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Immutable signed instrument version (SRS 7.1, 7.2). Each legally relevant instrument and amendment
 * is a separately identifiable version linked to the parent instrument; prior versions are never
 * rewritten or removed.
 */
@Entity
@Table(name = "guarantee_version",
        uniqueConstraints = @UniqueConstraint(name = "ux_guarantee_version",
                columnNames = { "guarantee_id", "version_number" }),
        indexes = {
                @Index(name = "ix_guarantee_version_guarantee", columnList = "guarantee_id"),
                @Index(name = "ix_guarantee_version_current", columnList = "guarantee_id,is_current")
        })
public class GuaranteeVersion extends ImmutableEntity {

    @Column(name = "guarantee_id", nullable = false)
    private UUID guaranteeId;

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "version_number", nullable = false)
    private Integer versionNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 20)
    private VersionKind kind = VersionKind.ORIGINAL;

    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @Column(name = "effective_to")
    private LocalDate effectiveTo;

    @Column(name = "amount", precision = 19, scale = 4)
    private java.math.BigDecimal amount;

    @Column(name = "currency", length = 3)
    private String currency;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    @Column(name = "reason", length = 1000)
    private String reason;

    @Column(name = "signed_by", length = 200)
    private String signedBy;

    @Column(name = "signed_by_role", length = 80)
    private String signedByRole;

    @Column(name = "signed_at")
    private Instant signedAt;

    @Column(name = "document_id")
    private UUID documentId;

    @Column(name = "document_checksum", length = 64)
    private String documentChecksum;

    @Column(name = "signature_validation_result", length = 40)
    private String signatureValidationResult;

    @Column(name = "signature_validated_at")
    private Instant signatureValidatedAt;

    @Column(name = "is_current", nullable = false)
    private boolean current = true;

    @Column(name = "supersedes_version_number")
    private Integer supersedesVersionNumber;

    @Column(name = "issuer_confirmation_reference", length = 160)
    private String issuerConfirmationReference;

    public enum VersionKind {
        ORIGINAL, AMENDMENT, EXTENSION, COUNTER_GUARANTEE, REPLACEMENT
    }

    public UUID getGuaranteeId() {
        return guaranteeId;
    }

    public void setGuaranteeId(UUID guaranteeId) {
        this.guaranteeId = guaranteeId;
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public Integer getVersionNumber() {
        return versionNumber;
    }

    public void setVersionNumber(Integer versionNumber) {
        this.versionNumber = versionNumber;
    }

    public VersionKind getKind() {
        return kind;
    }

    public void setKind(VersionKind kind) {
        this.kind = kind;
    }

    public LocalDate getEffectiveFrom() {
        return effectiveFrom;
    }

    public void setEffectiveFrom(LocalDate effectiveFrom) {
        this.effectiveFrom = effectiveFrom;
    }

    public LocalDate getEffectiveTo() {
        return effectiveTo;
    }

    public void setEffectiveTo(LocalDate effectiveTo) {
        this.effectiveTo = effectiveTo;
    }

    public java.math.BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(java.math.BigDecimal amount) {
        this.amount = amount;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public LocalDate getExpiryDate() {
        return expiryDate;
    }

    public void setExpiryDate(LocalDate expiryDate) {
        this.expiryDate = expiryDate;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public String getSignedBy() {
        return signedBy;
    }

    public void setSignedBy(String signedBy) {
        this.signedBy = signedBy;
    }

    public String getSignedByRole() {
        return signedByRole;
    }

    public void setSignedByRole(String signedByRole) {
        this.signedByRole = signedByRole;
    }

    public Instant getSignedAt() {
        return signedAt;
    }

    public void setSignedAt(Instant signedAt) {
        this.signedAt = signedAt;
    }

    public UUID getDocumentId() {
        return documentId;
    }

    public void setDocumentId(UUID documentId) {
        this.documentId = documentId;
    }

    public String getDocumentChecksum() {
        return documentChecksum;
    }

    public void setDocumentChecksum(String documentChecksum) {
        this.documentChecksum = documentChecksum;
    }

    public String getSignatureValidationResult() {
        return signatureValidationResult;
    }

    public void setSignatureValidationResult(String signatureValidationResult) {
        this.signatureValidationResult = signatureValidationResult;
    }

    public Instant getSignatureValidatedAt() {
        return signatureValidatedAt;
    }

    public void setSignatureValidatedAt(Instant signatureValidatedAt) {
        this.signatureValidatedAt = signatureValidatedAt;
    }

    public boolean isCurrent() {
        return current;
    }

    public void setCurrent(boolean current) {
        this.current = current;
    }

    public Integer getSupersedesVersionNumber() {
        return supersedesVersionNumber;
    }

    public void setSupersedesVersionNumber(Integer supersedesVersionNumber) {
        this.supersedesVersionNumber = supersedesVersionNumber;
    }

    public String getIssuerConfirmationReference() {
        return issuerConfirmationReference;
    }

    public void setIssuerConfirmationReference(String issuerConfirmationReference) {
        this.issuerConfirmationReference = issuerConfirmationReference;
    }
}