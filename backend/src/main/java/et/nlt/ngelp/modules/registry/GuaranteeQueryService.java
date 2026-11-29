package et.nlt.ngelp.modules.registry;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.audit.domain.CaseEvent;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import et.nlt.ngelp.modules.registry.api.RegistryApi.CaseEventResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeDetailResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeStatusHistoryResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeSummary;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeVersionResponse;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatusHistory;
import et.nlt.ngelp.modules.registry.domain.GuaranteeVersion;
import jakarta.persistence.criteria.Predicate;

/**
 * Institution-scoped registry search and response mapping (SRS 4.14, 9.3).
 *
 * <p>Results are always restricted to guarantees where the caller is the issuer, the applicant or the
 * beneficiary. Aggregates are computed on the same filtered set, so a cross-tenant total can never be
 * inferred from a dashboard metric.
 */
@Service
public class GuaranteeQueryService {

    private final GuaranteeRegistryService registryService;
    private final InstitutionRepository institutionRepository;

    public GuaranteeQueryService(GuaranteeRegistryService registryService,
            InstitutionRepository institutionRepository) {
        this.registryService = registryService;
        this.institutionRepository = institutionRepository;
    }

    @Transactional(readOnly = true)
    public PageResponse<GuaranteeSummary> search(AuthenticatedActor actor, GuaranteeStatus status,
            String guaranteeType, String search, String role, Pageable pageable) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && hasCrossTenantMandate(actor);
        var specification = (org.springframework.data.jpa.domain.Specification<Guarantee>) (root, query, cb) -> {
            List<Predicate> predicates = new java.util.ArrayList<>();
            if (!crossTenant) {
                if ("issuer".equalsIgnoreCase(role)) {
                    predicates.add(cb.equal(root.get("institutionId"), scope));
                } else if ("applicant".equalsIgnoreCase(role)) {
                    predicates.add(cb.equal(root.get("applicantInstitutionId"), scope));
                } else if ("beneficiary".equalsIgnoreCase(role)) {
                    predicates.add(cb.equal(root.get("beneficiaryInstitutionId"), scope));
                } else {
                    predicates.add(cb.or(
                            cb.equal(root.get("institutionId"), scope),
                            cb.equal(root.get("applicantInstitutionId"), scope),
                            cb.equal(root.get("beneficiaryInstitutionId"), scope)));
                }
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (guaranteeType != null && !guaranteeType.isBlank()) {
                GuaranteeType type = GuaranteeType.fromCode(guaranteeType);
                if (type == null) {
                    return cb.disjunction();
                }
                predicates.add(cb.equal(root.get("guaranteeType"), type));
            }
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("reference")), like),
                        cb.like(cb.lower(root.get("verificationCode")), like),
                        cb.like(cb.lower(root.get("issuerGuaranteeNumber")), like),
                        cb.like(cb.lower(root.get("applicantName")), like),
                        cb.like(cb.lower(root.get("beneficiaryName")), like),
                        cb.like(cb.lower(root.get("contractReference")), like)));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        Page<Guarantee> page = registryService.repository().findAll(specification, pageable);
        return PageResponse.from(page, this::toSummary);
    }

    public GuaranteeSummary toSummary(Guarantee guarantee) {
        return new GuaranteeSummary(guarantee.getId(), guarantee.getReference(),
                institutionName(guarantee.getInstitutionId()), guarantee.getApplicantName(),
                guarantee.getBeneficiaryName(), guarantee.getGuaranteeType().getDisplayName(),
                guarantee.getAmount(), guarantee.getCurrency(), guarantee.getStatus(), guarantee.getRegistryState(),
                guarantee.getIssueDate(), guarantee.getExpiryDate(),
                GuaranteeRegistryService.daysToExpiry(guarantee), guarantee.getSignatureStatus(),
                String.valueOf(guarantee.getRowVersion()));
    }

    public GuaranteeResponse toResponse(Guarantee guarantee) {
        return new GuaranteeResponse(guarantee.getId(), guarantee.getReference(), guarantee.getVerificationCode(),
                institutionName(guarantee.getInstitutionId()), guarantee.getApplicantName(),
                guarantee.getApplicantInstitutionId(), guarantee.getBeneficiaryName(),
                guarantee.getBeneficiaryInstitutionId(), guarantee.getApplicationReference(),
                guarantee.getIssuerGuaranteeNumber(), guarantee.getProductCode(), guarantee.getProductVersionLabel(),
                guarantee.getGuaranteeType(), guarantee.getGuaranteeType().getDisplayName(), guarantee.getAmount(),
                guarantee.getOutstandingAmount(), guarantee.getClaimedAmount(), guarantee.getSettledAmount(),
                guarantee.getCurrency(), guarantee.getIssueDate(), guarantee.getEffectiveDate(),
                guarantee.getExpiryDate(), guarantee.getStatus(), guarantee.getRegistryState(),
                guarantee.getContractReference(), guarantee.getContractTitle(), guarantee.getTenderReference(),
                guarantee.getSignatureStatus(), guarantee.isPublicAmountVisible(), guarantee.getCurrentVersion(),
                guarantee.getIssuerConfirmedAt(), guarantee.getReleasedAt(), guarantee.getDischargedAt(),
                guarantee.getClosedAt(), guarantee.getQuarantineReason(),
                GuaranteeRegistryService.daysToExpiry(guarantee), String.valueOf(guarantee.getRowVersion()),
                guarantee.getCreatedAt(), guarantee.getUpdatedAt());
    }

    public GuaranteeDetailResponse toDetail(Guarantee guarantee, List<GuaranteeVersion> versions,
            List<GuaranteeStatusHistory> history, List<CaseEvent> timeline) {
        return new GuaranteeDetailResponse(toResponse(guarantee),
                toVersionResponses(versions, guarantee.getCurrentVersion()), toHistoryResponses(history),
                toCaseEvents(timeline), null);
    }

    /**
     * Signed versions are append-only, so "current" is derived from the guarantee's authoritative
     * {@code current_version} rather than from a mutable flag on the historical row.
     */
    public List<GuaranteeVersionResponse> toVersionResponses(List<GuaranteeVersion> versions,
            Integer currentVersionNumber) {
        return versions.stream()
                .map(v -> new GuaranteeVersionResponse(v.getVersionNumber(), v.getKind().name(),
                        v.getEffectiveFrom(), v.getEffectiveTo(), v.getAmount(), v.getCurrency(), v.getExpiryDate(),
                        v.getReason(), v.getSignedBy(), v.getSignedByRole(), v.getSignedAt(), v.getDocumentChecksum(),
                        v.getSignatureValidationResult(), v.getVersionNumber().equals(currentVersionNumber),
                        v.getSupersedesVersionNumber(), v.getIssuerConfirmationReference()))
                .toList();
    }

    public List<GuaranteeStatusHistoryResponse> toHistoryResponses(List<GuaranteeStatusHistory> history) {
        return history.stream()
                .map(h -> new GuaranteeStatusHistoryResponse(h.getFromStatus(), h.getToStatus(), h.getSource(),
                        h.getActorId(), h.getReason(), h.getOccurredAt(), h.getRuleVersion()))
                .toList();
    }

    public List<CaseEventResponse> toCaseEvents(List<CaseEvent> events) {
        return events.stream()
                .map(e -> new CaseEventResponse(e.getEventType(), e.getTitle(), e.getDescription(),
                        e.getActorLabel(), e.getFromStatus(), e.getToStatus(), e.getOccurredAt(), e.getTone()))
                .toList();
    }

    private String institutionName(UUID id) {
        return id == null ? null
                : institutionRepository.findById(id).map(i -> i.getLegalName()).orElse(null);
    }

    private static boolean hasCrossTenantMandate(AuthenticatedActor actor) {
        return actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR, AuthenticatedActor.Roles.PLATFORM_AUDITOR,
                AuthenticatedActor.Roles.REGULATOR);
    }
}