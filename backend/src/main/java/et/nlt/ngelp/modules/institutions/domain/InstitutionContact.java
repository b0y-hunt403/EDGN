package et.nlt.ngelp.modules.institutions.domain;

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
 * Authorized institutional contact / representative (SRS 4.2). Stores business contact attributes
 * only; no credential material is held here (identity is owned by Keycloak).
 */
@Entity
@Table(name = "institution_contact", indexes = {
        @Index(name = "ix_institution_contact_institution", columnList = "institution_id"),
        @Index(name = "ix_institution_contact_email", columnList = "email")
})
public class InstitutionContact extends BaseEntity {

    @Column(name = "institution_id", nullable = false)
    private UUID institutionId;

    @Column(name = "full_name", nullable = false, length = 200)
    private String fullName;

    @Column(name = "position", length = 120)
    private String position;

    @Column(name = "email", nullable = false, length = 254)
    private String email;

    @Column(name = "phone", length = 40)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(name = "contact_role", nullable = false, length = 40)
    private ContactRole contactRole = ContactRole.GENERAL;

    @Column(name = "authorized_signatory", nullable = false)
    private boolean authorizedSignatory;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    public enum ContactRole {
        GENERAL, ONBOARDING_OFFICER, PRODUCT_OFFICER, OPERATIONS, TECHNICAL_INTEGRATION, SIGNATORY, FINANCE
    }

    public UUID getInstitutionId() {
        return institutionId;
    }

    public void setInstitutionId(UUID institutionId) {
        this.institutionId = institutionId;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getPosition() {
        return position;
    }

    public void setPosition(String position) {
        this.position = position;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public ContactRole getContactRole() {
        return contactRole;
    }

    public void setContactRole(ContactRole contactRole) {
        this.contactRole = contactRole;
    }

    public boolean isAuthorizedSignatory() {
        return authorizedSignatory;
    }

    public void setAuthorizedSignatory(boolean authorizedSignatory) {
        this.authorizedSignatory = authorizedSignatory;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }

    public void setRevokedAt(Instant revokedAt) {
        this.revokedAt = revokedAt;
    }
}