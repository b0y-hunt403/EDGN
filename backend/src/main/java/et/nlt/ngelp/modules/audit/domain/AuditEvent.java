package et.nlt.ngelp.modules.audit.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.ImmutableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Append-only, tamper-evident audit event (SRS 7.9, 9.6).
 *
 * <p>Each row stores a SHA-256 digest over the previous row's digest plus this event's canonical
 * fields. Removing or editing a row breaks verification of every following row. The backing table
 * additionally rejects {@code UPDATE}/{@code DELETE} at the database level, so privileged audit
 * modification is impossible even with direct SQL access.
 */
@Entity
@Table(name = "audit_event", indexes = {
        @Index(name = "ix_audit_event_object", columnList = "object_type,object_id"),
        @Index(name = "ix_audit_event_institution", columnList = "institution_id"),
        @Index(name = "ix_audit_event_actor", columnList = "actor_id"),
        @Index(name = "ix_audit_event_action", columnList = "action"),
        @Index(name = "ix_audit_event_occurred", columnList = "occurred_at"),
        @Index(name = "ix_audit_event_correlation", columnList = "correlation_id")
})
public class AuditEvent extends ImmutableEntity {

    @Column(name = "sequence_no", nullable = false, unique = true)
    private Long sequenceNo;

    @Column(name = "actor_id", length = 160)
    private String actorId;

    @Column(name = "actor_email", length = 254)
    private String actorEmail;

    @Column(name = "actor_roles", length = 400)
    private String actorRoles;

    @Column(name = "institution_id")
    private UUID institutionId;

    @Enumerated(EnumType.STRING)
    @Column(name = "actor_kind", nullable = false, length = 20)
    private ActorKind actorKind = ActorKind.USER;

    @Column(name = "action", nullable = false, length = 120)
    private String action;

    @Column(name = "object_type", nullable = false, length = 80)
    private String objectType;

    @Column(name = "object_id", length = 64)
    private String objectId;

    @Column(name = "object_reference", length = 80)
    private String objectReference;

    @Column(name = "object_version", length = 32)
    private String objectVersion;

    @Column(name = "outcome", nullable = false, length = 20)
    private String outcome = "SUCCESS";

    @Column(name = "reason_code", length = 80)
    private String reasonCode;

    @Column(name = "rule_version", length = 80)
    private String ruleVersion;

    @Column(name = "before_reference", length = 512)
    private String beforeReference;

    @Column(name = "after_reference", length = 512)
    private String afterReference;

    @Column(name = "source_ip", length = 64)
    private String sourceIp;

    @Column(name = "user_agent", length = 256)
    private String userAgent;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(name = "previous_hash", length = 64, nullable = false)
    private String previousHash;

    @Column(name = "entry_hash", length = 64, nullable = false)
    private String entryHash;

    public enum ActorKind {
        USER, SERVICE, SCHEDULED_JOB, EXTERNAL_SYSTEM, PUBLIC
    }

    public Long getSequenceNo() {
        return sequenceNo;
    }

    public void setSequenceNo(Long sequenceNo) {
        this.sequenceNo = sequenceNo;
    }

    public String getActorId() {
        return actorId;
    }

    public void setActorId(String actorId) {
        this.actorId = actorId;
    }

    public String getActorEmail() {
        return actorEmail;
    }

    public void setActorEmail(String actorEmail) {
        this.actorEmail = actorEmail;
    }

    public String getActorRoles() {
        return actorRoles;
    }

    public void setActorRoles(String actorRoles) {
        this.actorRoles = actorRoles;
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public ActorKind getActorKind() {
        return actorKind;
    }

    public void setActorKind(ActorKind actorKind) {
        this.actorKind = actorKind;
    }

    public String getAction() {
        return action;
    }

    public void setAction(String action) {
        this.action = action;
    }

    public String getObjectType() {
        return objectType;
    }

    public void setObjectType(String objectType) {
        this.objectType = objectType;
    }

    public String getObjectId() {
        return objectId;
    }

    public void setObjectId(String objectId) {
        this.objectId = objectId;
    }

    public String getObjectReference() {
        return objectReference;
    }

    public void setObjectReference(String objectReference) {
        this.objectReference = objectReference;
    }

    public String getObjectVersion() {
        return objectVersion;
    }

    public void setObjectVersion(String objectVersion) {
        this.objectVersion = objectVersion;
    }

    public String getOutcome() {
        return outcome;
    }

    public void setOutcome(String outcome) {
        this.outcome = outcome;
    }

    public String getReasonCode() {
        return reasonCode;
    }

    public void setReasonCode(String reasonCode) {
        this.reasonCode = reasonCode;
    }

    public String getRuleVersion() {
        return ruleVersion;
    }

    public void setRuleVersion(String ruleVersion) {
        this.ruleVersion = ruleVersion;
    }

    public String getBeforeReference() {
        return beforeReference;
    }

    public void setBeforeReference(String beforeReference) {
        this.beforeReference = beforeReference;
    }

    public String getAfterReference() {
        return afterReference;
    }

    public void setAfterReference(String afterReference) {
        this.afterReference = afterReference;
    }

    public String getSourceIp() {
        return sourceIp;
    }

    public void setSourceIp(String sourceIp) {
        this.sourceIp = sourceIp;
    }

    public String getUserAgent() {
        return userAgent;
    }

    public void setUserAgent(String userAgent) {
        this.userAgent = userAgent;
    }

    public Instant getOccurredAt() {
        return occurredAt;
    }

    public void setOccurredAt(Instant occurredAt) {
        this.occurredAt = occurredAt;
    }

    public String getPreviousHash() {
        return previousHash;
    }

    public void setPreviousHash(String previousHash) {
        this.previousHash = previousHash;
    }

    public String getEntryHash() {
        return entryHash;
    }

    public void setEntryHash(String entryHash) {
        this.entryHash = entryHash;
    }
}