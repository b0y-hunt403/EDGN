package et.nlt.ngelp.modules.registry.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.ImmutableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Append-only guarantee status history (SRS 7.2, 7.9). Records the preceding state, the effective
 * time, the source and the authorized actor for every lifecycle transition.
 */
@Entity
@Table(name = "guarantee_status_history", indexes = {
        @Index(name = "ix_gsh_guarantee", columnList = "guarantee_id,occurred_at"),
        @Index(name = "ix_gsh_institution", columnList = "institution_id")
})
public class GuaranteeStatusHistory extends ImmutableEntity {

    @Column(name = "guarantee_id", nullable = false)
    private UUID guaranteeId;

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "guarantee_reference", length = 60)
    private String guaranteeReference;

    @Column(name = "from_status", length = 30)
    private String fromStatus;

    @Column(name = "to_status", nullable = false, length = 30)
    private String toStatus;

    @Column(name = "source", nullable = false, length = 40)
    private String source;

    @Column(name = "actor_id", length = 160)
    private String actorId;

    @Column(name = "reason", length = 1000)
    private String reason;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(name = "rule_version", length = 80)
    private String ruleVersion;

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

    public String getGuaranteeReference() {
        return guaranteeReference;
    }

    public void setGuaranteeReference(String guaranteeReference) {
        this.guaranteeReference = guaranteeReference;
    }

    public String getFromStatus() {
        return fromStatus;
    }

    public void setFromStatus(String fromStatus) {
        this.fromStatus = fromStatus;
    }

    public String getToStatus() {
        return toStatus;
    }

    public void setToStatus(String toStatus) {
        this.toStatus = toStatus;
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public String getActorId() {
        return actorId;
    }

    public void setActorId(String actorId) {
        this.actorId = actorId;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public Instant getOccurredAt() {
        return occurredAt;
    }

    public void setOccurredAt(Instant occurredAt) {
        this.occurredAt = occurredAt;
    }

    public String getRuleVersion() {
        return ruleVersion;
    }

    public void setRuleVersion(String ruleVersion) {
        this.ruleVersion = ruleVersion;
    }
}