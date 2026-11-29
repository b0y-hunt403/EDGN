package et.nlt.ngelp.modules.identity.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Time-bounded role grant (SRS 4.1, 7.1, 10.1). An institution-scoped assignment names the
 * institution explicitly; a platform-scoped assignment has a {@code null} institution and is only
 * grantable to platform roles.
 */
@Entity
@Table(name = "user_role_assignment", indexes = {
        @Index(name = "ix_ura_user", columnList = "user_id"),
        @Index(name = "ix_ura_user_institution", columnList = "user_id,institution_id")
})
public class UserRoleAssignment extends BaseEntity {

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "institution_id")
    private UUID institutionId;

    @Column(name = "role_code", nullable = false, length = 60)
    private String roleCode;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private AssignmentStatus status = AssignmentStatus.ACTIVE;

    @Column(name = "valid_from", nullable = false)
    private Instant validFrom = Instant.now();

    @Column(name = "valid_until")
    private Instant validUntil;

    @Column(name = "granted_by", length = 160, nullable = false)
    private String grantedBy;

    @Column(name = "granted_reason", length = 400)
    private String grantedReason;

    @Column(name = "revoked_by", length = 160)
    private String revokedBy;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    public enum AssignmentStatus {
        ACTIVE, REVOKED, EXPIRED
    }

    public UUID getUserId() {
        return userId;
    }

    public void setUserId(UUID userId) {
        this.userId = userId;
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public String getRoleCode() {
        return roleCode;
    }

    public void setRoleCode(String roleCode) {
        this.roleCode = roleCode;
    }

    public AssignmentStatus getStatus() {
        return status;
    }

    public void setStatus(AssignmentStatus status) {
        this.status = status;
    }

    public Instant getValidFrom() {
        return validFrom;
    }

    public void setValidFrom(Instant validFrom) {
        this.validFrom = validFrom;
    }

    public Instant getValidUntil() {
        return validUntil;
    }

    public void setValidUntil(Instant validUntil) {
        this.validUntil = validUntil;
    }

    public String getGrantedBy() {
        return grantedBy;
    }

    public void setGrantedBy(String grantedBy) {
        this.grantedBy = grantedBy;
    }

    public String getGrantedReason() {
        return grantedReason;
    }

    public void setGrantedReason(String grantedReason) {
        this.grantedReason = grantedReason;
    }

    public String getRevokedBy() {
        return revokedBy;
    }

    public void setRevokedBy(String revokedBy) {
        this.revokedBy = revokedBy;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }

    public void setRevokedAt(Instant revokedAt) {
        this.revokedAt = revokedAt;
    }

    public boolean isEffective(Instant now) {
        return status == AssignmentStatus.ACTIVE && !validFrom.isAfter(now)
                && (validUntil == null || validUntil.isAfter(now));
    }
}