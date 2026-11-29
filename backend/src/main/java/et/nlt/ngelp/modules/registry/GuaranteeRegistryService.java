package et.nlt.ngelp.modules.registry;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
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
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.ApplicationTransitions;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.audit.CaseTimelineService;
import et.nlt.ngelp.modules.audit.domain.CaseEvent;
import et.nlt.ngelp.modules.documents.domain.Document;
import et.nlt.ngelp.modules.documents.domain.DocumentRepository;
import et.nlt.ngelp.modules.registry.api.RegistryApi.AmendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.DischargeRequestCommand;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ExtendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.IssueGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ReleaseRequestCommand;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeRelationship;
import et.nlt.ngelp.modules.registry.domain.GuaranteeRelationshipRepository;
import et.nlt.ngelp.modules.registry.domain.GuaranteeRepository;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatusHistory;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatusHistoryRepository;
import et.nlt.ngelp.modules.registry.domain.GuaranteeTransitions;
import et.nlt.ngelp.modules.registry.domain.GuaranteeVersion;
import et.nlt.ngelp.modules.registry.domain.GuaranteeVersionRepository;
import et.nlt.ngelp.modules.registry.domain.RegistryState;

/**
 * National guarantee registry and instrument lifecycle (SRS 4.6, 4.7, 4.8, 4.10, 7.2, 10.3, 10.5, 10.7).
 *
 * <p>Authority boundary: NGELP assigns the registry reference, stores the structured record and
 * verifies integrity. Issuance, amendments, extensions, release and discharge are recorded only from
 * an authorized issuer action. NGELP never reduces, extends or discharges an obligation on the basis
 * of an external project, payment or procurement signal.
 */
@Service
public class GuaranteeRegistryService {

    public static final String OBJECT_TYPE = "GUARANTEE";

    private final GuaranteeRepository guaranteeRepository;
    private final GuaranteeVersionRepository versionRepository;
    private final GuaranteeStatusHistoryRepository historyRepository;
    private final GuaranteeRelationshipRepository relationshipRepository;
    private final GuaranteeApplicationRepository applicationRepository;
    private final DocumentRepository documentRepository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;
    private final CaseTimelineService timelineService;
    private final ReferenceGenerator referenceGenerator;

    public GuaranteeRegistryService(GuaranteeRepository guaranteeRepository,
            GuaranteeVersionRepository versionRepository, GuaranteeStatusHistoryRepository historyRepository,
            GuaranteeRelationshipRepository relationshipRepository, GuaranteeApplicationRepository applicationRepository,
            DocumentRepository documentRepository, AuthorizationService authorizationService,
            AuditService auditService, CaseTimelineService timelineService, ReferenceGenerator referenceGenerator) {
        this.guaranteeRepository = guaranteeRepository;
        this.versionRepository = versionRepository;
        this.historyRepository = historyRepository;
        this.relationshipRepository = relationshipRepository;
        this.applicationRepository = applicationRepository;
        this.documentRepository = documentRepository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
        this.timelineService = timelineService;
        this.referenceGenerator = referenceGenerator;
    }

    // ---------------------------------------------------------------- issuance

    /**
     * Registers an issuer-confirmed issuance. Requires an application that has already passed the
     * issuer's maker-checker-approver chain and reached {@link ApplicationStatus#APPROVED}.
     */
    @Transactional
    public Guarantee issue(IssueGuaranteeRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ISSUE);
        GuaranteeApplication application = applicationRepository.findById(request.applicationId())
                .orElseThrow(() -> NgelpException.notFound("Application not found"));

        // Issuer authority: only the responsible issuer may confirm issuance.
        if (actor.institutionId() == null || !actor.institutionId().equals(application.getIssuerInstitutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the responsible issuer institution may confirm issuance");
        }
        if (application.getStatus() != ApplicationStatus.APPROVED) {
            throw NgelpException.invalidTransition(
                    "Issuance requires an approved application (current: " + application.getStatus() + ")");
        }
        // Duplicate-registration guard (SRS 7.2, 4.18).
        List<Guarantee> existing = guaranteeRepository.findByIssuerReference(actor.institutionId(),
                request.issuerGuaranteeNumber());
        if (!existing.isEmpty()) {
            throw new NgelpException(ErrorCode.DUPLICATE_REFERENCE,
                    "Issuer reference " + request.issuerGuaranteeNumber() + " is already registered as "
                            + existing.get(0).getReference());
        }
        if (!request.expiryDate().isAfter(request.effectiveDate())) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Expiry date must be after the effective date");
        }

        Guarantee guarantee = new Guarantee();
        guarantee.setInstitutionId(actor.institutionId());
        guarantee.setReference(referenceGenerator.guaranteeReference());
        guarantee.setVerificationCode(referenceGenerator.newVerificationCode());
        guarantee.setApplicationId(application.getId());
        guarantee.setApplicationReference(application.getReference());
        guarantee.setIssuerGuaranteeNumber(request.issuerGuaranteeNumber());
        guarantee.setApplicantInstitutionId(application.getInstitutionId());
        guarantee.setApplicantName(application.getApplicantName());
        guarantee.setBeneficiaryInstitutionId(application.getBeneficiaryInstitutionId());
        guarantee.setBeneficiaryName(application.getBeneficiaryName());
        guarantee.setProductId(application.getProductId());
        guarantee.setProductCode(application.getProductCode());
        guarantee.setProductVersionId(application.getProductVersionId());
        guarantee.setProductVersionLabel(application.getProductVersionLabel());
        guarantee.setGuaranteeType(application.getGuaranteeType());
        guarantee.setAmount(request.amount());
        guarantee.setOutstandingAmount(request.amount());
        guarantee.setCurrency(request.currency().toUpperCase());
        guarantee.setIssueDate(request.issueDate());
        guarantee.setEffectiveDate(request.effectiveDate());
        guarantee.setExpiryDate(request.expiryDate());
        guarantee.setContractReference(application.getContractReference());
        guarantee.setContractTitle(application.getContractTitle());
        guarantee.setTenderReference(application.getTenderReference());
        guarantee.setProcurementReference(application.getProcurementReference());
        guarantee.setPurpose(application.getPurpose());
        guarantee.setBranchCode(application.getIssuerBranchCode());
        guarantee.setRegistryState(RegistryState.ISSUER_CONFIRMED);
        guarantee.setStatus(GuaranteeStatus.ISSUED);
        guarantee.setIssuerConfirmedAt(Instant.now());
        guarantee.setIssuerConfirmedBy(actor.subject());
        guarantee.setIssuerConfirmationReference(request.issuerConfirmationReference());
        guarantee.setSignatureStatus(request.signatureValidationResult() == null ? "UNVERIFIED"
                : request.signatureValidationResult());
        guarantee.setCurrentVersion(1);

        Document signedDocument = null;
        if (request.signedDocumentReference() != null && !request.signedDocumentReference().isBlank()) {
            signedDocument = documentRepository.findByReference(request.signedDocumentReference())
                    .orElseThrow(() -> NgelpException.notFound(
                            "Signed instrument document not found: " + request.signedDocumentReference()));
            if (!signedDocument.getInstitutionId().equals(actor.institutionId())) {
                throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                        "The signed instrument belongs to another institution");
            }
            guarantee.setSignedDocumentId(signedDocument.getId());
            guarantee.setSignedDocumentChecksum(signedDocument.getChecksum());
        }
        Guarantee saved = guaranteeRepository.save(guarantee);

        GuaranteeVersion version = new GuaranteeVersion();
        version.setGuaranteeId(saved.getId());
        version.setInstitutionId(actor.institutionId());
        version.setVersionNumber(1);
        version.setKind(GuaranteeVersion.VersionKind.ORIGINAL);
        version.setEffectiveFrom(request.effectiveDate());
        version.setAmount(request.amount());
        version.setCurrency(request.currency().toUpperCase());
        version.setExpiryDate(request.expiryDate());
        version.setReason("Original issuance");
        version.setSignedBy(actor.email() == null ? actor.subject() : actor.email());
        version.setSignedByRole(String.join(",", actor.roles()));
        version.setSignedAt(Instant.now());
        version.setDocumentId(saved.getSignedDocumentId());
        version.setDocumentChecksum(saved.getSignedDocumentChecksum());
        version.setSignatureValidationResult(saved.getSignatureStatus());
        version.setCurrent(true);
        version.setIssuerConfirmationReference(request.issuerConfirmationReference());
        versionRepository.save(version);

        appendHistory(saved, null, GuaranteeStatus.ISSUED, "ISSUER_CONFIRMATION", actor.subject(),
                "Issuer-confirmed issuance", saved.getProductVersionLabel());

        // The application is only marked ISSUED now that the instrument is actually registered.
        ApplicationTransitions.assertAllowed(application.getStatus(), ApplicationStatus.ISSUED);
        application.setStatus(ApplicationStatus.ISSUED);
        applicationRepository.save(application);

        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                actor.institutionId(), "GUARANTEE_ISSUED", "Guarantee issued and registered",
                "Registry reference " + saved.getReference(), null, GuaranteeStatus.ISSUED.name(), "success");
        auditService.record(AuditActions.GUARANTEE_REGISTERED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                actor.institutionId(), saved.getProductVersionLabel(), Outcome.SUCCESS);
        return saved;
    }

    // ---------------------------------------------------------------- amendment / extension

    @Transactional
    public Guarantee amend(UUID guaranteeId, AmendGuaranteeRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        if (guarantee.getStatus() == GuaranteeStatus.RELEASED || guarantee.getStatus() == GuaranteeStatus.DISCHARGED
                || guarantee.getStatus() == GuaranteeStatus.CLOSED) {
            throw NgelpException.invalidTransition(
                    "A " + guarantee.getStatus() + " guarantee cannot be amended");
        }
        if (request.newAmount().compareTo(guarantee.getOutstandingAmount()) > 0) {
            // Increasing the guaranteed amount is a new instrument, not an amendment of this one.
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "An amendment may not increase the guaranteed amount; raise a new guarantee request");
        }
        BigDecimal previousAmount = guarantee.getOutstandingAmount();
        GuaranteeStatus previousStatus = guarantee.getStatus();

        guarantee.setOutstandingAmount(request.newAmount());
        guarantee.setExpiryDate(request.expiryDate());
        guarantee.setCurrency(request.currency().toUpperCase());
        Guarantee saved = guaranteeRepository.save(guarantee);

        createVersion(saved, actor, GuaranteeVersion.VersionKind.AMENDMENT, request.effectiveFrom(), null,
                request.newAmount(), request.currency(), request.expiryDate(), request.reason(),
                request.issuerConfirmationReference());

        applyStatus(saved, previousStatus, GuaranteeStatus.AMENDED, "ISSUER_AMENDMENT", actor.subject(),
                request.reason());
        appendHistory(saved, previousStatus, GuaranteeStatus.AMENDED, "ISSUER_AMENDMENT", actor.subject(),
                request.reason(), saved.getProductVersionLabel());
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                saved.getInstitutionId(), "GUARANTEE_AMENDED", "Guarantee amended",
                "Amount " + previousAmount + " -> " + request.newAmount(), previousStatus.name(),
                GuaranteeStatus.AMENDED.name(), "info");
        auditService.record(AuditActions.GUARANTEE_AMENDED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                saved.getProductVersionLabel(), saved.getInstitutionId(), saved.getProductVersionLabel(),
                Outcome.SUCCESS, "amount=" + previousAmount, "amount=" + request.newAmount());
        return saved;
    }

    @Transactional
    public Guarantee extend(UUID guaranteeId, ExtendGuaranteeRequest request) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        if (GuaranteeTransitions.isTerminal(guarantee.getStatus())) {
            throw NgelpException.invalidTransition("A " + guarantee.getStatus() + " guarantee cannot be extended");
        }
        if (!request.requestedExpiryDate().isAfter(guarantee.getExpiryDate())) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "The extended expiry date must be later than the current expiry date");
        }
        LocalDate previousExpiry = guarantee.getExpiryDate();
        GuaranteeStatus previousStatus = guarantee.getStatus();

        guarantee.setPreviousExpiryDate(previousExpiry);
        guarantee.setExpiryDate(request.requestedExpiryDate());
        Guarantee saved = guaranteeRepository.save(guarantee);

        createVersion(saved, actor, GuaranteeVersion.VersionKind.EXTENSION, LocalDate.now(), null,
                saved.getOutstandingAmount(), saved.getCurrency(), request.requestedExpiryDate(), request.reason(),
                request.issuerConfirmationReference());

        applyStatus(saved, previousStatus, GuaranteeStatus.EXTENDED, "ISSUER_EXTENSION", actor.subject(),
                request.reason());
        appendHistory(saved, previousStatus, GuaranteeStatus.EXTENDED, "ISSUER_EXTENSION", actor.subject(),
                request.reason(), saved.getProductVersionLabel());
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                saved.getInstitutionId(), "GUARANTEE_EXTENDED", "Guarantee extended",
                "Expiry " + previousExpiry + " -> " + request.requestedExpiryDate(), previousStatus.name(),
                GuaranteeStatus.EXTENDED.name(), "info");
        auditService.record(AuditActions.GUARANTEE_EXTENDED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                saved.getInstitutionId(), saved.getProductVersionLabel(), Outcome.SUCCESS);
        return saved;
    }

    // ---------------------------------------------------------------- release / discharge

    @Transactional
    public Guarantee requestRelease(UUID guaranteeId, ReleaseRequestCommand command) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.LIFECYCLE_REQUEST);
        Guarantee guarantee = requirePartyGuarantee(guaranteeId, actor);
        if (guarantee.getStatus() == GuaranteeStatus.UNDER_CLAIM || guarantee.getStatus() == GuaranteeStatus.CLAIMED) {
            throw NgelpException.invalidTransition(
                    "A guarantee under claim cannot be released until the claim is resolved");
        }
        GuaranteeStatus previous = guarantee.getStatus();
        applyStatus(guarantee, previous, GuaranteeStatus.RELEASE_REQUESTED, "BENEFICIARY_REQUEST", actor.subject(),
                command.reason());
        appendHistory(guarantee, previous, GuaranteeStatus.RELEASE_REQUESTED, "BENEFICIARY_REQUEST", actor.subject(),
                command.reason(), guarantee.getProductVersionLabel());
        timelineService.record(OBJECT_TYPE, String.valueOf(guarantee.getId()), guarantee.getReference(),
                guarantee.getInstitutionId(), "RELEASE_REQUESTED", "Release requested", command.reason(), previous.name(),
                GuaranteeStatus.RELEASE_REQUESTED.name(), "warning");
        auditService.record("GUARANTEE_RELEASE_REQUESTED", OBJECT_TYPE, guarantee.getId(), guarantee.getReference(),
                guarantee.getInstitutionId(), guarantee.getProductVersionLabel(), Outcome.SUCCESS);
        return guarantee;
    }

    @Transactional
    public Guarantee confirmRelease(UUID guaranteeId, ReleaseRequestCommand command) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        if (guarantee.getStatus() != GuaranteeStatus.RELEASE_REQUESTED) {
            throw NgelpException.invalidTransition(
                    "Release can only be confirmed for a guarantee with a pending release request");
        }
        GuaranteeStatus previous = guarantee.getStatus();
        guarantee.setReleasedAt(Instant.now());
        guarantee.setReleaseReference(command.issuerConfirmationReference());
        guaranteeRepository.save(guarantee);
        applyStatus(guarantee, previous, GuaranteeStatus.RELEASED, "ISSUER_CONFIRMATION", actor.subject(),
                command.reason());
        appendHistory(guarantee, previous, GuaranteeStatus.RELEASED, "ISSUER_CONFIRMATION", actor.subject(),
                command.reason(), guarantee.getProductVersionLabel());
        auditService.record(AuditActions.GUARANTEE_RELEASED, OBJECT_TYPE, guarantee.getId(), guarantee.getReference(),
                guarantee.getInstitutionId(), guarantee.getProductVersionLabel(), Outcome.SUCCESS);
        timelineService.record(OBJECT_TYPE, String.valueOf(guarantee.getId()), guarantee.getReference(),
                guarantee.getInstitutionId(), "GUARANTEE_RELEASED", "Release confirmed by issuer", command.reason(),
                previous.name(), GuaranteeStatus.RELEASED.name(), "success");
        return guarantee;
    }

    @Transactional
    public Guarantee confirmDischarge(UUID guaranteeId, DischargeRequestCommand command) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        if (guarantee.getDischargedAt() != null) {
            throw NgelpException.invalidTransition("Guarantee is already discharged");
        }
        GuaranteeStatus previous = guarantee.getStatus();
        guarantee.setDischargedAt(Instant.now());
        guarantee.setDischargeReference(command.issuerConfirmationReference());
        GuaranteeStatus target = previous == GuaranteeStatus.RELEASED ? GuaranteeStatus.RELEASED
                : GuaranteeStatus.DISCHARGED;
        guarantee.setStatus(target);
        guaranteeRepository.save(guarantee);
        appendHistory(guarantee, previous, target, "ISSUER_CONFIRMATION", actor.subject(), command.reason(),
                guarantee.getProductVersionLabel());
        auditService.record(AuditActions.GUARANTEE_DISCHARGED, OBJECT_TYPE, guarantee.getId(), guarantee.getReference(),
                guarantee.getInstitutionId(), guarantee.getProductVersionLabel(), Outcome.SUCCESS);
        timelineService.record(OBJECT_TYPE, String.valueOf(guarantee.getId()), guarantee.getReference(),
                guarantee.getInstitutionId(), "GUARANTEE_DISCHARGED", "Discharge confirmed by issuer",
                command.reason(), previous.name(), target.name(), "success");
        return guarantee;
    }

    @Transactional
    public Guarantee close(UUID guaranteeId, String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        if (guarantee.getDischargedAt() == null && guarantee.getReleasedAt() == null) {
            throw NgelpException.invalidTransition(
                    "Closure requires issuer-confirmed release or discharge evidence");
        }
        GuaranteeStatus previous = guarantee.getStatus();
        guarantee.setClosedAt(Instant.now());
        guaranteeRepository.save(guarantee);
        applyStatus(guarantee, previous, GuaranteeStatus.CLOSED, "ISSUER_CONFIRMATION", actor.subject(), reason);
        appendHistory(guarantee, previous, GuaranteeStatus.CLOSED, "ISSUER_CONFIRMATION", actor.subject(), reason,
                guarantee.getProductVersionLabel());
        return guarantee;
    }

    @Transactional
    public Guarantee quarantine(UUID guaranteeId, String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        GuaranteeStatus previous = guarantee.getStatus();
        guarantee.setQuarantineReason(reason);
        Guarantee saved = guaranteeRepository.save(guarantee);
        applyStatus(saved, previous, GuaranteeStatus.QUARANTINED, "FRAUD_REVIEW", actor.subject(), reason);
        appendHistory(saved, previous, GuaranteeStatus.QUARANTINED, "FRAUD_REVIEW", actor.subject(), reason,
                saved.getProductVersionLabel());
        auditService.record(AuditActions.GUARANTEE_QUARANTINED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                saved.getInstitutionId(), saved.getProductVersionLabel(), Outcome.SUCCESS);
        return saved;
    }

    /** Links a counter-guarantee as an independent, separately registered instrument. */
    @Transactional
    public GuaranteeRelationship linkCounterGuarantee(UUID guaranteeId, UUID counterGuaranteeId,
            GuaranteeRelationship.RelationshipType type, String notes) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.GUARANTEE_ADMINISTER);
        Guarantee guarantee = requireIssuerGuarantee(guaranteeId, actor);
        Guarantee counter = requireIssuerGuarantee(counterGuaranteeId, actor);
        if (guarantee.getId().equals(counterGuaranteeId)) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "A guarantee cannot be linked to itself");
        }
        GuaranteeRelationship relationship = new GuaranteeRelationship();
        relationship.setGuaranteeId(guarantee.getId());
        relationship.setRelatedGuaranteeId(counter.getId());
        relationship.setInstitutionId(guarantee.getInstitutionId());
        relationship.setRelationshipType(type);
        relationship.setIndependentInstrument(true);
        relationship.setNotes(notes);
        return relationshipRepository.save(relationship);
    }

    // ---------------------------------------------------------------- scheduled expiry

    /**
     * Calendar expiry sweep. Expiry never discharges an obligation and never touches a guarantee with
     * an unresolved demand, amendment or dispute (SRS 4.10).
     */
    @Transactional
    public int markExpired(LocalDate asOf, List<UUID> excludedGuaranteeIds) {
        int transitioned = 0;
        for (Guarantee guarantee : guaranteeRepository.findAll()) {
            if (guarantee.getExpiryDate() == null || guarantee.getExpiryDate().isAfter(asOf)) {
                continue;
            }
            if (guarantee.getStatus() == GuaranteeStatus.UNDER_CLAIM || guarantee.getStatus() == GuaranteeStatus.CLAIMED
                    || guarantee.getStatus() == GuaranteeStatus.PARTIALLY_SETTLED
                    || guarantee.getStatus() == GuaranteeStatus.RELEASE_REQUESTED) {
                continue;
            }
            if (excludedGuaranteeIds != null && excludedGuaranteeIds.contains(guarantee.getId())) {
                continue;
            }
            if (!GuaranteeTransitions.isAllowed(guarantee.getStatus(), GuaranteeStatus.EXPIRED)) {
                continue;
            }
            GuaranteeStatus previous = guarantee.getStatus();
            guarantee.setStatus(GuaranteeStatus.EXPIRED);
            guaranteeRepository.save(guarantee);
            appendHistory(guarantee, previous, GuaranteeStatus.EXPIRED, "SCHEDULED_JOB", "system",
                    "Calendar expiry date reached; obligation is not discharged", guarantee.getProductVersionLabel());
            auditService.recordSystem(AuditActions.GUARANTUE_STATUS_CHANGED, OBJECT_TYPE, guarantee.getId(),
                    guarantee.getReference(), guarantee.getInstitutionId(), guarantee.getProductVersionLabel(),
                    Outcome.SUCCESS, "status=EXPIRED");
            transitioned++;
        }
        return transitioned;
    }

    // ---------------------------------------------------------------- access

    @Transactional(readOnly = true)
    public Guarantee requireAccessible(UUID guaranteeId, String permission) {
        AuthenticatedActor actor = authorizationService.requireActor(permission);
        Guarantee guarantee = guaranteeRepository.findById(guaranteeId)
                .orElseThrow(() -> new NgelpException(ErrorCode.GUARANTEE_NOT_FOUND, "Guarantee not found"));
        assertPartyAccess(guarantee, actor);
        return guarantee;
    }

    /**
     * Party-based authorization: issuer, applicant and beneficiary institutions only, plus
     * explicitly authorized platform/oversight identities.
     */
    public void assertPartyAccess(Guarantee guarantee, AuthenticatedActor actor) {
        UUID caller = actor.institutionId();
        if (caller == null) {
            if (authorizationService.hasCrossTenantMandate(actor)) {
                return;
            }
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "No readable institution scope for this identity");
        }
        if (caller.equals(guarantee.getInstitutionId()) || caller.equals(guarantee.getApplicantInstitutionId())
                || (guarantee.getBeneficiaryInstitutionId() != null
                        && caller.equals(guarantee.getBeneficiaryInstitutionId()))) {
            return;
        }
        throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                "The requested guarantee belongs to a different institution");
    }

    public Guarantee requireIssuerGuarantee(UUID guaranteeId, AuthenticatedActor actor) {
        Guarantee guarantee = guaranteeRepository.findById(guaranteeId)
                .orElseThrow(() -> new NgelpException(ErrorCode.GUARANTEE_NOT_FOUND, "Guarantee not found"));
        if (actor.institutionId() == null || !actor.institutionId().equals(guarantee.getInstitutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the issuing institution may perform this action");
        }
        return guarantee;
    }

    private Guarantee requirePartyGuarantee(UUID guaranteeId, AuthenticatedActor actor) {
        Guarantee guarantee = guaranteeRepository.findById(guaranteeId)
                .orElseThrow(() -> new NgelpException(ErrorCode.GUARANTEE_NOT_FOUND, "Guarantee not found"));
        assertPartyAccess(guarantee, actor);
        return guarantee;
    }

    @Transactional(readOnly = true)
    public List<GuaranteeVersion> versions(UUID guaranteeId) {
        return versionRepository.findByGuaranteeIdOrderByVersionNumberAsc(guaranteeId);
    }

    /** Authoritative current version number for a guarantee. */
    @Transactional(readOnly = true)
    public Integer currentVersionOf(UUID guaranteeId) {
        return guaranteeRepository.findById(guaranteeId).map(Guarantee::getCurrentVersion).orElse(null);
    }

    @Transactional(readOnly = true)
    public List<GuaranteeStatusHistory> history(UUID guaranteeId) {
        return historyRepository.findByGuaranteeIdOrderByOccurredAtAsc(guaranteeId);
    }

    @Transactional(readOnly = true)
    public List<GuaranteeRelationship> relationships(UUID guaranteeId) {
        return relationshipRepository.findByGuaranteeId(guaranteeId);
    }

    @Transactional(readOnly = true)
    public List<CaseEvent> timeline(UUID guaranteeId) {
        return timelineService.timeline(OBJECT_TYPE, String.valueOf(guaranteeId));
    }

    // ---------------------------------------------------------------- helpers

    private GuaranteeVersion createVersion(Guarantee guarantee, AuthenticatedActor actor,
            GuaranteeVersion.VersionKind kind, LocalDate effectiveFrom, LocalDate effectiveTo, BigDecimal amount,
            String currency, LocalDate expiryDate, String reason, String confirmationReference) {
        // Signed instrument versions are append-only: a superseded version is never rewritten. The
        // authoritative current version is guarantee.current_version.
        Integer nextVersion = guarantee.getCurrentVersion() + 1;

        GuaranteeVersion version = new GuaranteeVersion();
        version.setGuaranteeId(guarantee.getId());
        version.setInstitutionId(guarantee.getInstitutionId());
        version.setVersionNumber(nextVersion);
        version.setKind(kind);
        version.setEffectiveFrom(effectiveFrom);
        version.setEffectiveTo(effectiveTo);
        version.setAmount(amount);
        version.setCurrency(currency);
        version.setExpiryDate(expiryDate);
        version.setReason(reason);
        version.setSignedBy(actor.email() == null ? actor.subject() : actor.email());
        version.setSignedByRole(String.join(",", actor.roles()));
        version.setSignedAt(Instant.now());
        version.setDocumentChecksum(guarantee.getSignedDocumentChecksum());
        version.setSignatureValidationResult(guarantee.getSignatureStatus());
        version.setCurrent(true);
        version.setSupersedesVersionNumber(guarantee.getCurrentVersion());
        version.setIssuerConfirmationReference(confirmationReference);
        GuaranteeVersion saved = versionRepository.save(version);

        guarantee.setCurrentVersion(nextVersion);
        guaranteeRepository.save(guarantee);
        return saved;
    }

    private void applyStatus(Guarantee guarantee, GuaranteeStatus from, GuaranteeStatus to, String source,
            String actorId, String reason) {
        GuaranteeTransitions.assertAllowed(from, to);
        guarantee.setStatus(to);
        guaranteeRepository.save(guarantee);
    }

    private void appendHistory(Guarantee guarantee, GuaranteeStatus from, GuaranteeStatus to, String source,
            String actorId, String reason, String ruleVersion) {
        GuaranteeStatusHistory history = new GuaranteeStatusHistory();
        history.setGuaranteeId(guarantee.getId());
        history.setInstitutionId(guarantee.getInstitutionId());
        history.setGuaranteeReference(guarantee.getReference());
        history.setFromStatus(from == null ? null : from.name());
        history.setToStatus(to.name());
        history.setSource(source);
        history.setActorId(actorId);
        history.setReason(reason);
        history.setRuleVersion(ruleVersion);
        history.setOccurredAt(Instant.now());
        history.setCreatedAt(Instant.now());
        historyRepository.save(history);
    }

    public static long daysToExpiry(Guarantee guarantee) {
        return ChronoUnit.DAYS.between(LocalDate.now(), guarantee.getExpiryDate());
    }

    @Transactional(readOnly = true)
    public Guarantee findByReference(String reference) {
        return guaranteeRepository.findByReference(reference).orElse(null);
    }

    @Transactional(readOnly = true)
    public Guarantee findByVerificationCode(String code) {
        return guaranteeRepository.findByVerificationCode(code).orElse(null);
    }

    @Transactional(readOnly = true)
    public GuaranteeRepository repository() {
        return guaranteeRepository;
    }
}