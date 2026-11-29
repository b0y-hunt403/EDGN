package et.nlt.ngelp.modules.registry.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import et.nlt.ngelp.common.persistence.TenantAwareRepository;

/**
 * Registry access. Tenant-scoped reads always go through {@code findAllByTenant}; cross-tenant
 * search is available only to explicitly authorized platform/oversight identities.
 */
public interface GuaranteeRepository extends TenantAwareRepository<Guarantee> {

    Optional<Guarantee> findByReference(String reference);

    Optional<Guarantee> findByVerificationCode(String verificationCode);

    boolean existsByReference(String reference);

    /**
     * Uniqueness of the issuer's own reference within the issuer institution (SRS 4.6: validate
     * issuer reference uniqueness and detect replayed or conflicting issuance messages).
     */
    @Query("""
            select g from Guarantee g
            where g.institutionId = :institutionId
              and g.issuerGuaranteeNumber = :issuerReference
            """)
    List<Guarantee> findByIssuerReference(@Param("institutionId") UUID institutionId,
            @Param("issuerReference") String issuerReference);

    @Query("""
            select g from Guarantee g
            where g.applicantInstitutionId = :institutionId or g.beneficiaryInstitutionId = :institutionId
            """)
    Page<Guarantee> findForCounterparty(@Param("institutionId") UUID institutionId, Pageable pageable);

    long countByStatus(GuaranteeStatus status);

    long countByStatusAndInstitutionId(GuaranteeStatus status, UUID institutionId);
}