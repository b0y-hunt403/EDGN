package et.nlt.ngelp.modules.applications;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ApplicationResponse;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ApplicationSummary;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ValidationOutcome;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.audit.CaseTimelineService;
import et.nlt.ngelp.modules.audit.domain.CaseEvent;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import jakarta.persistence.criteria.Predicate;

/**
 * Institution-scoped application search and response mapping (SRS 4.14, 9.3).
 *
 * <p>Search is always restricted to the institutions the caller is a party to; a caller can never
 * widen the result set by passing another institution identifier, filter or page.
 */
@Service
public class ApplicationQueryService {

    private final GuaranteeApplicationRepository repository;
    private final InstitutionRepository institutionRepository;
    private final CaseTimelineService timelineService;
    private final ApplicationService applicationService;

    public ApplicationQueryService(GuaranteeApplicationRepository repository,
            InstitutionRepository institutionRepository, CaseTimelineService timelineService,
            ApplicationService applicationService) {
        this.repository = repository;
        this.institutionRepository = institutionRepository;
        this.timelineService = timelineService;
        this.applicationService = applicationService;
    }

    @Transactional(readOnly = true)
    public PageResponse<ApplicationSummary> search(AuthenticatedActor actor, ApplicationStatus status,
            String reference, String search, String role, Pageable pageable) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && hasCrossTenantMandate(actor);
        var specification = (org.springframework.data.jpa.domain.Specification<GuaranteeApplication>) (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (!crossTenant) {
                predicates.add(cb.or(
                        cb.equal(root.get("institutionId"), scope),
                        cb.equal(root.get("issuerInstitutionId"), scope),
                        cb.equal(root.get("beneficiaryInstitutionId"), scope)));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (reference != null && !reference.isBlank()) {
                predicates.add(cb.like(cb.lower(root.get("reference")), "%" + reference.trim().toLowerCase() + "%"));
            }
            if (search != null && !search.isBlank()) {
                String like = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("applicantName")), like),
                        cb.like(cb.lower(root.get("beneficiaryName")), like),
                        cb.like(cb.lower(root.get("contractReference")), like),
                        cb.like(cb.lower(root.get("reference")), like)));
            }
            if ("issuer".equalsIgnoreCase(role)) {
                predicates.add(cb.equal(root.get("issuerInstitutionId"), scope));
            } else if ("applicant".equalsIgnoreCase(role)) {
                predicates.add(cb.equal(root.get("institutionId"), scope));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<GuaranteeApplication> page = repository.findAll(specification, pageable);
        return PageResponse.from(page, this::toSummary);
    }

    public ApplicationSummary toSummary(GuaranteeApplication application) {
        return new ApplicationSummary(application.getId(), application.getReference(), application.getStatus(),
                application.getApplicantName(), application.getBeneficiaryName(),
                institutionName(application.getIssuerInstitutionId()),
                application.getGuaranteeType().getDisplayName(), application.getAmount(), application.getCurrency(),
                application.getPriority(), application.getSubmittedAt(), application.getSlaDueAt(),
                String.valueOf(application.getRowVersion()));
    }

    public ApplicationResponse toResponse(GuaranteeApplication application) {
        Institution issuer = institutionRepository.findById(application.getIssuerInstitutionId()).orElse(null);
        Institution applicant = institutionRepository.findById(application.getInstitutionId()).orElse(null);
        ValidationOutcome validation = null;
        try {
            validation = applicationService.validate(application);
        } catch (RuntimeException ex) {
            validation = new ValidationOutcome(application.getValidationRuleVersion(), false, List.of());
        }
        return new ApplicationResponse(application.getId(), application.getReference(), application.getStatus(),
                application.getApplicantName(), application.getApplicantRegistrationNumber(),
                application.getBeneficiaryName(), application.getBeneficiaryRegistrationNumber(),
                application.getBeneficiaryInstitutionId(), application.getIssuerInstitutionId(),
                application.getIssuerBranchCode(), issuer == null ? null : issuer.getLegalName(),
                applicant == null ? null : applicant.getLegalName(), application.getProductCode(),
                application.getProductVersionLabel(), application.getGuaranteeType(),
                application.getGuaranteeType().getDisplayName(), application.getAmount(), application.getCurrency(),
                application.getContractReference(), application.getContractTitle(), application.getContractValue(),
                application.getTenderReference(), application.getProcurementReference(), application.getPurpose(),
                application.getRequestedEffectiveDate(), application.getRequestedExpiryDate(),
                application.getPriority(), application.getAssignedUserId(), application.getSubmittedAt(),
                application.getDecidedAt(), application.getIssuerDecisionReference(), application.getDecisionReason(),
                application.getSlaDueAt(), application.getExternalReference(),
                String.valueOf(application.getRowVersion()), application.getCreatedAt(), application.getUpdatedAt(),
                validation);
    }

    @Transactional(readOnly = true)
    public List<ApplicationController.TimelineEntry> timeline(UUID applicationId) {
        return timelineService.timeline(ApplicationService.OBJECT_TYPE, String.valueOf(applicationId)).stream()
                .map(this::toTimelineEntry)
                .toList();
    }

    public ApplicationController.TimelineEntry toTimelineEntry(CaseEvent event) {
        return new ApplicationController.TimelineEntry(event.getEventType(), event.getTitle(), event.getDescription(),
                event.getActorLabel(), event.getFromStatus(), event.getToStatus(), event.getOccurredAt(),
                event.getTone());
    }

    private String institutionName(UUID id) {
        return id == null ? null : institutionRepository.findById(id).map(Institution::getLegalName).orElse(null);
    }

    private static boolean hasCrossTenantMandate(AuthenticatedActor actor) {
        return actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR, AuthenticatedActor.Roles.PLATFORM_AUDITOR,
                AuthenticatedActor.Roles.REGULATOR);
    }
}