package et.nlt.ngelp.modules.products.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Immutable, effective-dated product rule version (SRS 4.3: versioned product definitions, correct
 * effective version applied to new transactions without silently changing issued instruments).
 *
 * <p>{@code rulePayload} holds the configurable, versioned rule parameters (required evidence,
 * currency, amount constraints, validity, permitted lifecycle events, approval path, SBD/rule source
 * and effective date). Numerical thresholds, permitted security instruments and exceptions are
 * stored here as data so that later legal amendments never rewrite historical transactions.
 */
@Entity
@Table(name = "guarantee_product_version",
        uniqueConstraints = @UniqueConstraint(name = "ux_product_version", columnNames = { "product_id",
                "version_number" }),
        indexes = {
                @Index(name = "ix_product_version_status", columnList = "status"),
                @Index(name = "ix_product_version_effective", columnList = "effective_from")
        })
public class GuaranteeProductVersion extends BaseEntity {

    @Column(name = "product_id", nullable = false)
    private UUID productId;

    @Column(name = "version_number", nullable = false)
    private Integer versionNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private VersionStatus status = VersionStatus.DRAFT;

    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @Column(name = "effective_to")
    private LocalDate effectiveTo;

    /** Configurable rule parameters as a JSON document; see {@code docs/erd.md}. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "rule_payload", columnDefinition = "jsonb", nullable = false)
    private String rulePayload = "{}";

    /** Product-specific required data fields as a JSON document. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "required_fields", columnDefinition = "jsonb", nullable = false)
    private String requiredFields = "[]";

    /** Required evidence/document types as a JSON document. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "required_evidence", columnDefinition = "jsonb", nullable = false)
    private String requiredEvidence = "[]";

    @Column(name = "default_currency", length = 3, nullable = false)
    private String defaultCurrency = "ETB";

    @Column(name = "allowed_currencies", columnDefinition = "varchar[]", nullable = false)
    private String[] allowedCurrencies = {"ETB", "USD", "EUR"};

    @Column(name = "legal_source", length = 250)
    private String legalSource;

    @Column(name = "legal_source_version", length = 80)
    private String legalSourceVersion;

    @Column(name = "template_reference", length = 250)
    private String templateReference;

    @Column(name = "published_by", length = 160)
    private String publishedBy;

    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(name = "change_summary", length = 1000)
    private String changeSummary;

    @Column(name = "impact_assessment", length = 2000)
    private String impactAssessment;

    public enum VersionStatus {
        DRAFT, PUBLISHED, RETIRED
    }

    public UUID getProductId() {
        return productId;
    }

    public void setProductId(UUID productId) {
        this.productId = productId;
    }

    public Integer getVersionNumber() {
        return versionNumber;
    }

    public void setVersionNumber(Integer versionNumber) {
        this.versionNumber = versionNumber;
    }

    public VersionStatus getStatus() {
        return status;
    }

    public void setStatus(VersionStatus status) {
        this.status = status;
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

    public String getRulePayload() {
        return rulePayload;
    }

    public void setRulePayload(String rulePayload) {
        this.rulePayload = rulePayload;
    }

    public String getRequiredFields() {
        return requiredFields;
    }

    public void setRequiredFields(String requiredFields) {
        this.requiredFields = requiredFields;
    }

    public String getRequiredEvidence() {
        return requiredEvidence;
    }

    public void setRequiredEvidence(String requiredEvidence) {
        this.requiredEvidence = requiredEvidence;
    }

    public String getDefaultCurrency() {
        return defaultCurrency;
    }

    public void setDefaultCurrency(String defaultCurrency) {
        this.defaultCurrency = defaultCurrency;
    }

    public String[] getAllowedCurrencies() {
        return allowedCurrencies;
    }

    public void setAllowedCurrencies(String[] allowedCurrencies) {
        this.allowedCurrencies = allowedCurrencies;
    }

    public String getLegalSource() {
        return legalSource;
    }

    public void setLegalSource(String legalSource) {
        this.legalSource = legalSource;
    }

    public String getLegalSourceVersion() {
        return legalSourceVersion;
    }

    public void setLegalSourceVersion(String legalSourceVersion) {
        this.legalSourceVersion = legalSourceVersion;
    }

    public String getTemplateReference() {
        return templateReference;
    }

    public void setTemplateReference(String templateReference) {
        this.templateReference = templateReference;
    }

    public String getPublishedBy() {
        return publishedBy;
    }

    public void setPublishedBy(String publishedBy) {
        this.publishedBy = publishedBy;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(Instant publishedAt) {
        this.publishedAt = publishedAt;
    }

    public String getChangeSummary() {
        return changeSummary;
    }

    public void setChangeSummary(String changeSummary) {
        this.changeSummary = changeSummary;
    }

    public String getImpactAssessment() {
        return impactAssessment;
    }

    public void setImpactAssessment(String impactAssessment) {
        this.impactAssessment = impactAssessment;
    }

    public String versionLabel() {
        return "v" + versionNumber;
    }
}