package et.nlt.ngelp.modules.institutions.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Tenant root. Every other institution-scoped record references this row, which makes the tenant
 * boundary explicit and enforceable (SRS 2.5, 9.3).
 *
 * <p>This table is intentionally NOT a {@link et.nlt.ngelp.common.persistence.TenantEntity}: an
 * institution is itself a tenant, so it must be creatable by a platform operator or by self-service
 * registration before it has any users.
 */
@Entity
@Table(name = "institution", indexes = {
        @Index(name = "ux_institution_code", columnList = "code", unique = true),
        @Index(name = "ix_institution_status", columnList = "status"),
        @Index(name = "ix_institution_type", columnList = "institution_type")
})
public class Institution extends BaseEntity {

    @Column(name = "code", nullable = false, length = 40)
    private String code;

    @Column(name = "legal_name", nullable = false, length = 250)
    private String legalName;

    @Column(name = "trading_name", length = 250)
    private String tradingName;

    @Enumerated(EnumType.STRING)
    @Column(name = "institution_type", nullable = false, length = 30)
    private InstitutionType institutionType;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private InstitutionStatus status = InstitutionStatus.DRAFT;

    /** Tax identification number / registration number as issued by the competent authority. */
    @Column(name = "registration_number", length = 80)
    private String registrationNumber;

    /** Authorised licence or certificate reference supporting issuance authority. */
    @Column(name = "licence_reference", length = 120)
    private String licenceReference;

    @Column(name = "licence_valid_until")
    private LocalDate licenceValidUntil;

    @Column(name = "country_code", length = 3, nullable = false)
    private String countryCode = "ETH";

    @Column(name = "region", length = 80)
    private String region;

    @Column(name = "city", length = 120)
    private String city;

    @Column(name = "address", length = 400)
    private String address;

    @Column(name = "contact_email", length = 254)
    private String contactEmail;

    @Column(name = "contact_phone", length = 40)
    private String contactPhone;

    /** Integration base endpoint. Only ever populated for certified sandbox/production adapters. */
    @Column(name = "integration_base_url", length = 400)
    private String integrationBaseUrl;

    @Column(name = "integration_status", length = 30)
    private String integrationStatus;

    @Column(name = "data_sharing_scope", length = 1000)
    private String dataSharingScope;

    @Column(name = "activated_at")
    private Instant activatedAt;

    @Column(name = "suspended_at")
    private Instant suspendedAt;

    @Column(name = "status_reason", length = 400)
    private String statusReason;

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getLegalName() {
        return legalName;
    }

    public void setLegalName(String legalName) {
        this.legalName = legalName;
    }

    public String getTradingName() {
        return tradingName;
    }

    public void setTradingName(String tradingName) {
        this.tradingName = tradingName;
    }

    public InstitutionType getInstitutionType() {
        return institutionType;
    }

    public void setInstitutionType(InstitutionType institutionType) {
        this.institutionType = institutionType;
    }

    public InstitutionStatus getStatus() {
        return status;
    }

    public void setStatus(InstitutionStatus status) {
        this.status = status;
    }

    public String getRegistrationNumber() {
        return registrationNumber;
    }

    public void setRegistrationNumber(String registrationNumber) {
        this.registrationNumber = registrationNumber;
    }

    public String getLicenceReference() {
        return licenceReference;
    }

    public void setLicenceReference(String licenceReference) {
        this.licenceReference = licenceReference;
    }

    public LocalDate getLicenceValidUntil() {
        return licenceValidUntil;
    }

    public void setLicenceValidUntil(LocalDate licenceValidUntil) {
        this.licenceValidUntil = licenceValidUntil;
    }

    public String getCountryCode() {
        return countryCode;
    }

    public void setCountryCode(String countryCode) {
        this.countryCode = countryCode;
    }

    public String getRegion() {
        return region;
    }

    public void setRegion(String region) {
        this.region = region;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city;
    }

    public String getAddress() {
        return address;
    }

    public void setAddress(String address) {
        this.address = address;
    }

    public String getContactEmail() {
        return contactEmail;
    }

    public void setContactEmail(String contactEmail) {
        this.contactEmail = contactEmail;
    }

    public String getContactPhone() {
        return contactPhone;
    }

    public void setContactPhone(String contactPhone) {
        this.contactPhone = contactPhone;
    }

    public String getIntegrationBaseUrl() {
        return integrationBaseUrl;
    }

    public void setIntegrationBaseUrl(String integrationBaseUrl) {
        this.integrationBaseUrl = integrationBaseUrl;
    }

    public String getIntegrationStatus() {
        return integrationStatus;
    }

    public void setIntegrationStatus(String integrationStatus) {
        this.integrationStatus = integrationStatus;
    }

    public String getDataSharingScope() {
        return dataSharingScope;
    }

    public void setDataSharingScope(String dataSharingScope) {
        this.dataSharingScope = dataSharingScope;
    }

    public Instant getActivatedAt() {
        return activatedAt;
    }

    public void setActivatedAt(Instant activatedAt) {
        this.activatedAt = activatedAt;
    }

    public Instant getSuspendedAt() {
        return suspendedAt;
    }

    public void setSuspendedAt(Instant suspendedAt) {
        this.suspendedAt = suspendedAt;
    }

    public String getStatusReason() {
        return statusReason;
    }

    public void setStatusReason(String statusReason) {
        this.statusReason = statusReason;
    }

    public boolean isActive() {
        return status == InstitutionStatus.ACTIVE;
    }

    public UUID id() {
        return getId();
    }
}