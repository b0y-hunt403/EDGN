package et.nlt.ngelp.modules.institutions.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Per-institution product activation (SRS 4.2, 4.3). Records that a product version is eligible for
 * an institution. It never grants issuance authority by itself and never auto-activates.
 */
@Entity
@Table(name = "institution_product_activation", indexes = {
        @Index(name = "ix_upa_institution", columnList = "institution_id"),
        @Index(name = "ux_upa_institution_product_version", columnList = "institution_id,product_id,product_version_id",
                unique = true)
})
public class InstitutionProductActivation extends BaseEntity {

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "product_id", nullable = false)
    private UUID productId;

    @Column(name = "product_version_id", nullable = false)
    private UUID productVersionId;

    @Column(name = "eligible", nullable = false)
    private boolean eligible;

    @Column(name = "active", nullable = false)
    private boolean active;

    @Column(name = "approved_by", length = 160)
    private String approvedBy;

    @Column(name = "approved_at")
    private Instant approvedAt;

    @Column(name = "evidence_reference", length = 250)
    private String evidenceReference;

    @Column(name = "decision_reason", length = 500)
    private String decisionReason;

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public UUID getProductId() {
        return productId;
    }

    public void setProductId(UUID productId) {
        this.productId = productId;
    }

    public UUID getProductVersionId() {
        return productVersionId;
    }

    public void setProductVersionId(UUID productVersionId) {
        this.productVersionId = productVersionId;
    }

    public boolean isEligible() {
        return eligible;
    }

    public void setEligible(boolean eligible) {
        this.eligible = eligible;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public String getApprovedBy() {
        return approvedBy;
    }

    public void setApprovedBy(String approvedBy) {
        this.approvedBy = approvedBy;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public void setApprovedAt(Instant approvedAt) {
        this.approvedAt = approvedAt;
    }

    public String getEvidenceReference() {
        return evidenceReference;
    }

    public void setEvidenceReference(String evidenceReference) {
        this.evidenceReference = evidenceReference;
    }

    public String getDecisionReason() {
        return decisionReason;
    }

    public void setDecisionReason(String decisionReason) {
        this.decisionReason = decisionReason;
    }
}