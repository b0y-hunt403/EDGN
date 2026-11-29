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
 * Platform user projection of an identity held by the approved identity provider (Keycloak).
 *
 * <p>NGELP never stores passwords, password hashes or client secrets. This row mirrors only the
 * identity attributes needed for authorization decisions, evidence and audit (SRS 4.1, 9.2).
 */
@Entity
@Table(name = "platform_user", indexes = {
        @Index(name = "ux_platform_user_subject", columnList = "identity_subject", unique = true),
        @Index(name = "ix_platform_user_email", columnList = "email")
})
public class PlatformUser extends BaseEntity {

    @Column(name = "identity_subject", nullable = false, length = 190)
    private String identitySubject;

    @Column(name = "email", nullable = false, length = 254)
    private String email;

    @Column(name = "full_name", length = 200)
    private String fullName;

    @Column(name = "job_title", length = 120)
    private String jobTitle;

    @Column(name = "phone", length = 40)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private UserStatus status = UserStatus.ACTIVE;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    @Column(name = "suspended_at")
    private Instant suspendedAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "status_reason", length = 400)
    private String statusReason;

    /** Identity provider the subject belongs to (Keycloak realm/issuer). */
    @Column(name = "identity_provider", length = 120)
    private String identityProvider;

    public enum UserStatus {
        PENDING, ACTIVE, SUSPENDED, REVOKED
    }

    public String getIdentitySubject() {
        return identitySubject;
    }

    public void setIdentitySubject(String identitySubject) {
        this.identitySubject = identitySubject;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getJobTitle() {
        return jobTitle;
    }

    public void setJobTitle(String jobTitle) {
        this.jobTitle = jobTitle;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public UserStatus getStatus() {
        return status;
    }

    public void setStatus(UserStatus status) {
        this.status = status;
    }

    public Instant getLastLoginAt() {
        return lastLoginAt;
    }

    public void setLastLoginAt(Instant lastLoginAt) {
        this.lastLoginAt = lastLoginAt;
    }

    public Instant getSuspendedAt() {
        return suspendedAt;
    }

    public void setSuspendedAt(Instant suspendedAt) {
        this.suspendedAt = suspendedAt;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }

    public void setRevokedAt(Instant revokedAt) {
        this.revokedAt = revokedAt;
    }

    public String getStatusReason() {
        return statusReason;
    }

    public void setStatusReason(String statusReason) {
        this.statusReason = statusReason;
    }

    public String getIdentityProvider() {
        return identityProvider;
    }

    public void setIdentityProvider(String identityProvider) {
        this.identityProvider = identityProvider;
    }

    public UUID id() {
        return getId();
    }
}