package et.nlt.ngelp.modules.registry.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.TenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

@Entity
@Table(name = "guarantee_relationship",
        uniqueConstraints = @UniqueConstraint(name = "ux_guarantee_relationship",
                columnNames = { "guarantee_id", "related_guarantee_id", "relationship_type" }),
        indexes = {
                @Index(name = "ix_guarantee_relationship_guarantee", columnList = "guarantee_id"),
                @Index(name = "ix_guarantee_relationship_related", columnList = "related_guarantee_id")
        })
public class GuaranteeRelationship extends TenantEntity {

    @Column(name = "guarantee_id", nullable = false)
    private UUID guaranteeId;

    @Column(name = "related_guarantee_id", nullable = false)
    private UUID relatedGuaranteeId;

    @Enumerated(EnumType.STRING)
    @Column(name = "relationship_type", nullable = false, length = 30)
    private RelationshipType relationshipType;

    @Column(name = "independent_instrument", nullable = false)
    private boolean independentInstrument = true;

    @Column(name = "established_at", nullable = false)
    private Instant establishedAt = Instant.now();

    @Column(name = "notes", length = 500)
    private String notes;

    public enum RelationshipType {
        COUNTER_GUARANTEE,
        PRIMARY,
        ADVISED
    }

    public UUID getGuaranteeId() {
        return guaranteeId;
    }

    public void setGuaranteeId(UUID guaranteeId) {
        this.guaranteeId = guaranteeId;
    }

    public UUID getRelatedGuaranteeId() {
        return relatedGuaranteeId;
    }

    public void setRelatedGuaranteeId(UUID relatedGuaranteeId) {
        this.relatedGuaranteeId = relatedGuaranteeId;
    }

    public RelationshipType getRelationshipType() {
        return relationshipType;
    }

    public void setRelationshipType(RelationshipType relationshipType) {
        this.relationshipType = relationshipType;
    }

    public boolean isIndependentInstrument() {
        return independentInstrument;
    }

    public void setIndependentInstrument(boolean independentInstrument) {
        this.independentInstrument = independentInstrument;
    }

    public Instant getEstablishedAt() {
        return establishedAt;
    }

    public void setEstablishedAt(Instant establishedAt) {
        this.establishedAt = establishedAt;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }
}