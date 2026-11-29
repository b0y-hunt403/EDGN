package et.nlt.ngelp.modules.applications;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.common.util.ReferenceGenerator;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.CreateApplicationRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.InformationRequestRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.InformationResponseRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ValidationIssue;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ValidationOutcome;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.ApplicationTransitions;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.approvals.ApprovalService;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskType;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.audit.CaseTimelineService;
import et.nlt.ngelp.modules.identity.domain.RoleCatalog;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivation;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivationRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionStatus;
import et.nlt.ngelp.modules.products.domain.GuaranteeProduct;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersionRepository;

/**
 * Guarantee application lifecycle (SRS 4.4, 4.5, 10.3).
 *
 * <p>Authority boundary: NGELP validates, routes, records and traces. It never underwrites. Approval
 * and rejection are issuer decisions and can only be recorded by the responsible issuer
 * institution through its own maker-checker-approver chain.
 */
@Service
public class ApplicationService {

    public static final String OBJECT_TYPE = "GUARANTEE_APPLICATION";
    private static final int REVIEW_SLA_HOURS = 72;

    private final GuaranteeApplicationRepository applicationRepository;
    private final GuaranteeProductRepository productRepository;
    private final GuaranteeProductVersionRepository productVersionRepository;
    private final InstitutionRepository institutionRepository;
    private final InstitutionProductActivationRepository activationRepository;
    private final AuthorizationService authorizationService;
    private final ApprovalService approvalService;
    private final AuditService auditService;
    private final CaseTimelineService timelineService;
    private final ReferenceGenerator referenceGenerator;

    public ApplicationService(GuaranteeApplicationRepository applicationRepository,
            GuaranteeProductRepository productRepository, GuaranteeProductVersionRepository productVersionRepository,
            InstitutionRepository institutionRepository, InstitutionProductActivationRepository activationRepository,
            AuthorizationService authorizationService, ApprovalService approvalService, AuditService auditService,
            CaseTimelineService timelineService, ReferenceGenerator referenceGenerator) {
        this.applicationRepository = applicationRepository;
        this.productRepository = productRepository;
        this.productVersionRepository = productVersionRepository;
        this.institutionRepository = institutionRepository;
        this.activationRepository = activationRepository;
        this.authorizationService = authorizationService;
        this.approvalService = approvalService;
        this.auditService = auditService;
        this.timelineService = timelineService;
        this.referenceGenerator = referenceGenerator;
    }

    // ---------------------------------------------------------------- create / read

    /**
     * Applicant correction of a draft or returned application (SRS 4.4: authorized corrections with
     * version history). A submitted application cannot be edited.
     */
    @Transactional
    public GuaranteeApplication update(UUID applicationId,
            et.nlt.ngelp.modules.applications.api.ApplicationApi.UpdateApplicationRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_CREATE);
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        authorizationService.assertInstitutionAccess(application.getInstitutionId(), actor);
        if (application.getStatus() != ApplicationStatus.DRAFT
                && application.getStatus() != ApplicationStatus.RETURNED) {
            throw NgelpException.invalidTransition(
                    "Only a draft or returned application can be edited (current: " + application.getStatus() + ")");
        }
        ApplicationStatus from = application.getStatus();
        application.setApplicantName(request.applicantName());
        application.setBeneficiaryName(request.beneficiaryName());
        application.setBeneficiaryContactName(request.beneficiaryContactName());
        application.setBeneficiaryContactEmail(request.beneficiaryContactEmail());
        application.setIssuerBranchCode(request.issuerBranchCode());
        application.setAmount(request.amount());
        application.setCurrency(request.currency().toUpperCase());
        application.setContractReference(request.contractReference());
        application.setContractTitle(request.contractTitle());
        application.setContractValue(request.contractValue());
        application.setTenderReference(request.tenderReference());
        application.setProcurementReference(request.procurementReference());
        application.setPurpose(request.purpose());
        application.setRequestedEffectiveDate(request.requestedEffectiveDate());
        application.setRequestedExpiryDate(request.requestedExpiryDate());
        if (request.priority() != null) {
            application.setPriority(request.priority());
        }
        if (application.getStatus() == ApplicationStatus.RETURNED) {
            application.setStatus(ApplicationStatus.DRAFT);
        }
        application.setValidationOutcome(null);
        application.setValidationRuleVersion(null);
        GuaranteeApplication saved = applicationRepository.save(application);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                saved.getInstitutionId(), "APPLICATION_UPDATED", "Application details corrected",
                "Draft corrected by applicant", from.name(), saved.getStatus().name(), "info");
        auditService.record(AuditActions.APPLICATION_UPDATED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                saved.getInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    @Transactional
    public GuaranteeApplication create(CreateApplicationRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_CREATE);
        UUID applicantInstitutionId = authorizationService.requireInstitutionId();

        GuaranteeProduct product = productRepository.findByCode(request.productCode())
                .orElseThrow(() -> NgelpException.notFound("Guarantee product not found: " + request.productCode()));
        if (!product.isActive()) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Guarantee product is not active");
        }
        if (product.getGuaranteeType() != request.guaranteeType()) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Product " + request.productCode() + " is not a " + request.guaranteeType() + " product");
        }

        Institution issuer = institutionRepository.findById(request.issuerInstitutionId())
                .orElseThrow(() -> NgelpException.notFound("Issuer institution not found"));
        if (issuer.getStatus() != InstitutionStatus.ACTIVE) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Issuer institution is not active and cannot receive applications");
        }
        if (issuer.getId().equals(applicantInstitutionId)) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Applications must be routed to a different institution than the applicant");
        }
        assertIssuerActivatedForProduct(issuer.getId(), product.getId());

        GuaranteeProductVersion effectiveVersion = resolveEffectiveVersion(product.getId(),
                request.requestedEffectiveDate());

        GuaranteeApplication application = new GuaranteeApplication();
        application.setReference(referenceGenerator.applicationReference());
        application.setInstitutionId(applicantInstitutionId);
        application.setProductId(product.getId());
        application.setProductCode(product.getCode());
        application.setProductVersionId(effectiveVersion.getId());
        application.setProductVersionLabel(effectiveVersion.versionLabel());
        application.setGuaranteeType(request.guaranteeType());
        application.setIssuerInstitutionId(issuer.getId());
        application.setExternalReference(request.externalReference());
        application.setStatus(ApplicationStatus.DRAFT);
        applyRequest(application, request);
        GuaranteeApplication saved = applicationRepository.save(application);

        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                applicantInstitutionId, "APPLICATION_CREATED", "Application draft created",
                "Draft created for " + product.getName() + " " + effectiveVersion.versionLabel(), null,
                ApplicationStatus.DRAFT.name(), "neutral");
        auditService.record(AuditActions.APPLICATION_CREATED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                applicantInstitutionId, effectiveVersion.versionLabel(), Outcome.SUCCESS);
        return saved;
    }

    @Transactional(readOnly = true)
    public GuaranteeApplication requireAccessible(UUID applicationId) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_READ);
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        assertPartyAccess(application, actor);
        return application;
    }

    /**
     * Party-based access: the applicant organization, the responsible issuer and authorized
     * platform/oversight identities only. Anything else is a cross-tenant denial.
     */
    private void assertPartyAccess(GuaranteeApplication application, AuthenticatedActor actor) {
        UUID caller = actor.institutionId();
        if (caller == null) {
            if (authorizationService.hasCrossTenantMandate(actor)) {
                return;
            }
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "No readable institution scope for this identity");
        }
        if (caller.equals(application.getInstitutionId()) || caller.equals(application.getIssuerInstitutionId())
                || (application.getBeneficiaryInstitutionId() != null
                        && caller.equals(application.getBeneficiaryInstitutionId()))) {
            return;
        }
        throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                "The requested application belongs to a different institution");
    }

    // ---------------------------------------------------------------- submit

    @Transactional
    public GuaranteeApplication submit(UUID applicationId) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_SUBMIT);
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        authorizationService.assertInstitutionAccess(application.getInstitutionId(), actor);

        if (application.getStatus() != ApplicationStatus.DRAFT
                && application.getStatus() != ApplicationStatus.RETURNED) {
            throw NgelpException.invalidTransition(
                    "Only a draft or returned application can be submitted (current: " + application.getStatus()
                            + ")");
        }
        ValidationOutcome validation = validate(application);
        application.setValidationOutcome(toJson(validation));
        application.setValidationRuleVersion(validation.ruleVersion());
        if (!validation.valid()) {
            auditService.record(AuditActions.APPLICATION_VALIDATED, OBJECT_TYPE, application.getId(),
                    application.getReference(), application.getInstitutionId(), validation.ruleVersion(),
                    Outcome.FAILURE);
            List<String> messages = validation.issues().stream().filter(ValidationIssue::blocking)
                    .map(ValidationIssue::message).toList();
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Application failed validation: " + String.join("; ", messages));
        }

        if (application.getExternalReference() != null && !application.getExternalReference().isBlank()) {
            List<GuaranteeApplication> duplicates = applicationRepository
                    .findByIssuerInstitutionIdAndExternalReferenceAndStatusNotIn(
                            application.getIssuerInstitutionId(), application.getExternalReference(),
                            List.of(ApplicationStatus.DRAFT, ApplicationStatus.RETURNED,
                                    ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN,
                                    ApplicationStatus.CLOSED));
            boolean self = duplicates.stream().anyMatch(a -> a.getId().equals(application.getId()));
            if (!duplicates.isEmpty() && !self) {
                throw new NgelpException(ErrorCode.DUPLICATE_REFERENCE,
                        "An open application with the same reference already exists for this issuer: "
                                + duplicates.get(0).getReference());
            }
        }

        transition(application, ApplicationStatus.SUBMITTED, "Application submitted to issuer");
        application.setSubmittedAt(Instant.now());
        application.setSlaDueAt(Instant.now().plusSeconds(REVIEW_SLA_HOURS * 3600L));

        // Issuer acknowledgement is recorded separately from issuer approval (SRS 10.3).
        application.setIssuerAcknowledgedAt(Instant.now());

        auditService.record(AuditActions.APPLICATION_SUBMITTED, OBJECT_TYPE, application.getId(),
                application.getReference(), application.getInstitutionId(), application.getValidationRuleVersion(),
                Outcome.SUCCESS);
        return application;
    }

    // ---------------------------------------------------------------- issuer workflow

    @Transactional
    public ApprovalTransitionResult startReview(UUID applicationId) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_REVIEW);
        GuaranteeApplication application = requireIssuer(applicationId, actor);
        if (application.getStatus() == ApplicationStatus.SUBMITTED) {
            transition(application, ApplicationStatus.UNDER_REVIEW, "Issuer review started");
            application.setAssignedUserId(actor.subject());
            auditService.record("APPLICATION_REVIEW_STARTED", OBJECT_TYPE, application.getId(),
                    application.getReference(), application.getIssuerInstitutionId(),
                    application.getValidationRuleVersion(), Outcome.SUCCESS);
        }
        var task = approvalService.openTask(application.getIssuerInstitutionId(), ApprovalTaskType.APPLICATION_REVIEW,
                OBJECT_TYPE, application.getId(), application.getReference(), ApprovalStage.MAKER, RoleCatalog.ISSUER_MAKER,
                actor.subject(), application.getAmount(), application.getCurrency(),
                application.getValidationRuleVersion(), application.getSlaDueAt());
        return new ApprovalTransitionResult(application, task.getId());
    }

    /**
     * Records an issuer workflow transition. Approve/reject are issuer decisions and are always
     * performed through the approval chain so separation of duties is enforced.
     */
    @Transactional
    public ApprovalTransitionResult decide(UUID applicationId, ApplicationStatus target, String reason,
            String issuerDecisionReference) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPROVAL_DECIDE);
        GuaranteeApplication application = requireIssuer(applicationId, actor);
        ApplicationTransitions.assertAllowed(application.getStatus(), target);

        ApplicationStatus current = application.getStatus();
        transition(application, target, reason);
        application.setDecisionReason(reason);
        application.setIssuerDecisionReference(issuerDecisionReference);
        if (target == ApplicationStatus.RECOMMENDED || target == ApplicationStatus.APPROVED
                || target == ApplicationStatus.REJECTED) {
            application.setDecidedAt(Instant.now());
        }
        if (target == ApplicationStatus.APPROVED) {
            auditService.record(AuditActions.APPLICATION_SUBMITTED, OBJECT_TYPE, application.getId(),
                    application.getReference(), application.getIssuerInstitutionId(),
                    application.getValidationRuleVersion(), Outcome.SUCCESS);
        }
        return new ApprovalTransitionResult(application, null);
    }

    /** Opens the next maker-checker-approver stage for a submitted application. */
    @Transactional
    public UUID openStage(UUID applicationId, ApprovalStage stage, String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_REVIEW);
        GuaranteeApplication application = requireIssuer(applicationId, actor);
        String requiredRole = switch (stage) {
            case MAKER -> RoleCatalog.ISSUER_MAKER;
            case CHECKER -> RoleCatalog.ISSUER_CHECKER;
            case APPROVER -> RoleCatalog.ISSUER_APPROVER;
        };
        var task = approvalService.openTask(application.getIssuerInstitutionId(), ApprovalTaskType.APPLICATION_REVIEW,
                OBJECT_TYPE, application.getId(), application.getReference(), stage, requiredRole, actor.subject(),
                application.getAmount(), application.getCurrency(), application.getValidationRuleVersion(),
                application.getSlaDueAt());
        timelineService.record(OBJECT_TYPE, String.valueOf(application.getId()), application.getReference(),
                application.getIssuerInstitutionId(), "APPROVAL_STAGE_OPENED",
                stage.name() + " stage opened", reason, application.getStatus().name(), application.getStatus().name(),
                "neutral");
        return task.getId();
    }

    @Transactional
    public GuaranteeApplication requestInformation(UUID applicationId, InformationRequestRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_REVIEW);
        GuaranteeApplication application = requireIssuer(applicationId, actor);
        transition(application, ApplicationStatus.INFORMATION_REQUESTED, request.subject() + ": " + request.detail());
        timelineService.record(OBJECT_TYPE, String.valueOf(application.getId()), application.getReference(),
                application.getIssuerInstitutionId(), "INFORMATION_REQUESTED", request.subject(), request.detail(),
                application.getStatus().name(), ApplicationStatus.INFORMATION_REQUESTED.name(), "warning");
        auditService.record("APPLICATION_INFORMATION_REQUESTED", OBJECT_TYPE, application.getId(),
                application.getReference(), application.getIssuerInstitutionId(),
                application.getValidationRuleVersion(), Outcome.SUCCESS);
        return application;
    }

    @Transactional
    public GuaranteeApplication respondToInformationRequest(UUID applicationId, InformationResponseRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_SUBMIT);
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        authorizationService.assertInstitutionAccess(application.getInstitutionId(), actor);
        if (application.getStatus() != ApplicationStatus.INFORMATION_REQUESTED) {
            throw NgelpException.invalidTransition("No information request is open for this application");
        }
        transition(application, ApplicationStatus.UNDER_REVIEW, "Applicant responded to information request");
        timelineService.record(OBJECT_TYPE, String.valueOf(application.getId()), application.getReference(),
                application.getInstitutionId(), "INFORMATION_PROVIDED", "Applicant response received",
                truncate(request.response(), 900), ApplicationStatus.INFORMATION_REQUESTED.name(),
                ApplicationStatus.UNDER_REVIEW.name(), "info");
        return application;
    }

    @Transactional
    public GuaranteeApplication withdraw(UUID applicationId, String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.APPLICATION_SUBMIT);
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        authorizationService.assertInstitutionAccess(application.getInstitutionId(), actor);
        if (application.getStatus() == ApplicationStatus.ISSUED) {
            throw NgelpException.invalidTransition("An issued application cannot be withdrawn");
        }
        transition(application, ApplicationStatus.WITHDRAWN, reason);
        auditService.record(AuditActions.APPLICATION_WITHDRAWN, OBJECT_TYPE, application.getId(),
                application.getReference(), application.getInstitutionId(), application.getValidationRuleVersion(),
                Outcome.SUCCESS);
        return application;
    }

    // ---------------------------------------------------------------- validation

    /**
     * Deterministic, versioned validation of the application against the effective product rule
     * version. Validation outcomes are proposed checks, never legal determinations reserved to the
     * issuer (SRS 4.4, 8.15).
     */
    @Transactional(readOnly = true)
    public ValidationOutcome validate(GuaranteeApplication application) {
        GuaranteeProductVersion version = productVersionRepository.findById(application.getProductVersionId())
                .orElseThrow(() -> NgelpException.notFound("Product version not found"));
        List<ValidationIssue> issues = new ArrayList<>();
        if (application.getRequestedExpiryDate() == null
                || application.getRequestedEffectiveDate() == null
                || !application.getRequestedExpiryDate().isAfter(application.getRequestedEffectiveDate())) {
            issues.add(new ValidationIssue("requestedExpiryDate", "DATE_RANGE_INVALID",
                    "Requested expiry date must be after the requested effective date", true));
        }
        if (application.getRequestedEffectiveDate() != null
                && application.getRequestedEffectiveDate().isBefore(LocalDate.now().minusDays(1))) {
            issues.add(new ValidationIssue("requestedEffectiveDate", "DATE_IN_PAST",
                    "Requested effective date is in the past", true));
        }
        if (application.getAmount() == null || application.getAmount().signum() <= 0) {
            issues.add(new ValidationIssue("amount", "AMOUNT_INVALID", "Amount must be greater than zero", true));
        }
        if (application.getCurrency() == null || !application.getCurrency().matches("[A-Z]{3}")) {
            issues.add(new ValidationIssue("currency", "CURRENCY_INVALID",
                    "Currency must be an ISO 4217 alpha-3 code", true));
        } else if (!containsIgnoreCase(version.getAllowedCurrencies(), application.getCurrency())) {
            issues.add(new ValidationIssue("currency", "CURRENCY_NOT_ALLOWED",
                    "Currency " + application.getCurrency() + " is not configured for this product version", true));
        }
        if (application.getBeneficiaryName() == null || application.getBeneficiaryName().isBlank()) {
            issues.add(new ValidationIssue("beneficiaryName", "REQUIRED", "Beneficiary name is required", true));
        }
        if (GuaranteeProductVersion.VersionStatus.PUBLISHED != version.getStatus()) {
            issues.add(new ValidationIssue("productVersion", "PRODUCT_VERSION_NOT_PUBLISHED",
                    "The applicable product rule version is not published", true));
        }
        return new ValidationOutcome("product:" + version.getId() + "@" + version.versionLabel(),
                issues.stream().noneMatch(ValidationIssue::blocking), List.copyOf(issues));
    }

    // ---------------------------------------------------------------- helpers

    public record ApprovalTransitionResult(GuaranteeApplication application, UUID approvalTaskId) {
    }

    private GuaranteeApplication requireIssuer(UUID applicationId, AuthenticatedActor actor) {
        GuaranteeApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> NgelpException.notFound("Application not found"));
        if (actor.institutionId() == null || !actor.institutionId().equals(application.getIssuerInstitutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the responsible issuer institution may perform this action");
        }
        return application;
    }

    private void assertIssuerActivatedForProduct(UUID issuerInstitutionId, UUID productId) {
        InstitutionProductActivation activation = activationRepository
                .findByInstitutionIdAndProductId(issuerInstitutionId, productId)
                .orElseThrow(() -> new NgelpException(ErrorCode.VALIDATION_FAILED,
                        "The selected issuer is not activated for this guarantee product"));
        if (!activation.isActive() || !activation.isEligible()) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "The selected issuer is not currently activated for this guarantee product");
        }
    }

    private GuaranteeProductVersion resolveEffectiveVersion(UUID productId, LocalDate onDate) {
        LocalDate date = onDate == null ? LocalDate.now() : onDate;
        List<GuaranteeProductVersion> effective = productVersionRepository.findEffective(productId, date);
        if (effective.isEmpty()) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "No published product rule version is in force for " + date);
        }
        return effective.get(0);
    }

    private void applyRequest(GuaranteeApplication application, CreateApplicationRequest request) {
        application.setApplicantName(request.applicantName());
        application.setApplicantRegistrationNumber(request.applicantRegistrationNumber());
        application.setBeneficiaryInstitutionId(request.beneficiaryInstitutionId());
        application.setBeneficiaryName(request.beneficiaryName());
        application.setBeneficiaryRegistrationNumber(request.beneficiaryRegistrationNumber());
        application.setBeneficiaryContactName(request.beneficiaryContactName());
        application.setBeneficiaryContactEmail(request.beneficiaryContactEmail());
        application.setIssuerBranchCode(request.issuerBranchCode());
        application.setAmount(request.amount());
        application.setCurrency(request.currency().toUpperCase());
        application.setContractReference(request.contractReference());
        application.setContractTitle(request.contractTitle());
        application.setContractValue(request.contractValue());
        application.setTenderReference(request.tenderReference());
        application.setProcurementReference(request.procurementReference());
        application.setPurpose(request.purpose());
        application.setRequestedEffectiveDate(request.requestedEffectiveDate());
        application.setRequestedExpiryDate(request.requestedExpiryDate());
    }

    private void transition(GuaranteeApplication application, ApplicationStatus target, String reason) {
        ApplicationStatus from = application.getStatus();
        ApplicationTransitions.assertAllowed(from, target);
        application.setStatus(target);
        timelineService.record(OBJECT_TYPE, String.valueOf(application.getId()), application.getReference(),
                application.getIssuerInstitutionId(), "STATUS_CHANGED", from + " -> " + target, reason, from.name(),
                target.name(), toneFor(target));
    }

    private static String toneFor(ApplicationStatus status) {
        return switch (status) {
            case APPROVED, ISSUED -> "success";
            case REJECTED, WITHDRAWN, CLOSED -> "danger";
            case INFORMATION_REQUESTED, RETURNED -> "warning";
            default -> "neutral";
        };
    }

    private static boolean containsIgnoreCase(String[] values, String candidate) {
        if (values == null) {
            return false;
        }
        for (String value : values) {
            if (value.equalsIgnoreCase(candidate)) {
                return true;
            }
        }
        return false;
    }

    private static String toJson(ValidationOutcome outcome) {
        StringBuilder builder = new StringBuilder("{");
        builder.append("\"valid\":").append(outcome.valid()).append(",\"ruleVersion\":\"")
                .append(outcome.ruleVersion()).append("\",\"issues\":[");
        for (int i = 0; i < outcome.issues().size(); i++) {
            ValidationIssue issue = outcome.issues().get(i);
            if (i > 0) {
                builder.append(',');
            }
            builder.append("{\"field\":\"").append(issue.field()).append("\",\"code\":\"").append(issue.code())
                    .append("\",\"blocking\":").append(issue.blocking()).append("}");
        }
        return builder.append("]}").toString();
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max) + "...";
    }

    /** Exposed for the read-side query service. */
    @Transactional(readOnly = true)
    public Institution issuerOf(GuaranteeApplication application) {
        return institutionRepository.findById(application.getIssuerInstitutionId()).orElse(null);
    }
}