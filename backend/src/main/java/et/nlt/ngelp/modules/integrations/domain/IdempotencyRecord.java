package et.nlt.ngelp.modules.integrations.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Durable record of a retried state-changing operation (SRS 8.4, 11.6).
 *
 * <p>Idempotency is scoped to institution + operation + key. The stored payload digest detects
 * conflicting reuse of a key, and the stored response is replayed verbatim for an exact duplicate so
 * no duplicate guarantee, claim or lifecycle action is ever created.
 */
@Entity
@Table(name = "idempotency_record",
        uniqueConstraints = @UniqueConstraint(name = "ux_idempotency_scope",
                columnNames = { "institution_id", "operation", "idempotency_key" }),
        indexes = @Index(name = "ix_idempotency_created", columnList = "created_at"))
public class IdempotencyRecord extends BaseEntity {

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "operation", nullable = false, length = 120)
    private String operation;

    @Column(name = "idempotency_key", nullable = false, length = 160)
    private String idempotencyKey;

    @Column(name = "payload_hash", nullable = false, length = 64)
    private String payloadHash;

    @Column(name = "state", nullable = false, length = 20)
    private String state = State.IN_PROGRESS.name();

    @Column(name = "response_status")
    private Integer responseStatus;

    @Column(name = "response_body", columnDefinition = "text")
    private String responseBody;

    @Column(name = "resource_reference", length = 80)
    private String resourceReference;

    @Column(name = "completed_at")
    private Instant completedAt;

    public enum State {
        IN_PROGRESS, COMPLETED, FAILED
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public String getOperation() {
        return operation;
    }

    public void setOperation(String operation) {
        this.operation = operation;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public void setIdempotencyKey(String idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }

    public String getPayloadHash() {
        return payloadHash;
    }

    public void setPayloadHash(String payloadHash) {
        this.payloadHash = payloadHash;
    }

    public String getState() {
        return state;
    }

    public void setState(String state) {
        this.state = state;
    }

    public Integer getResponseStatus() {
        return responseStatus;
    }

    public void setResponseStatus(Integer responseStatus) {
        this.responseStatus = responseStatus;
    }

    public String getResponseBody() {
        return responseBody;
    }

    public void setResponseBody(String responseBody) {
        this.responseBody = responseBody;
    }

    public String getResourceReference() {
        return resourceReference;
    }

    public void setResourceReference(String resourceReference) {
        this.resourceReference = resourceReference;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(Instant completedAt) {
        this.completedAt = completedAt;
    }
}