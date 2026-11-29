package et.nlt.ngelp.modules.institutions;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.institutions.InstitutionController.ActivateProductRequest;
import et.nlt.ngelp.modules.institutions.InstitutionController.ChangeStatusRequest;
import et.nlt.ngelp.modules.institutions.InstitutionController.ContactResponse;
import et.nlt.ngelp.modules.institutions.InstitutionController.CreateContactRequest;
import et.nlt.ngelp.modules.institutions.InstitutionController.InstitutionResponse;
import et.nlt.ngelp.modules.institutions.InstitutionController.ProductActivationResponse;
import et.nlt.ngelp.modules.institutions.InstitutionController.RegisterInstitutionRequest;
import et.nlt.ngelp.modules.institutions.InstitutionController.UpdateInstitutionRequest;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionContact;
import et.nlt.ngelp.modules.institutions.domain.InstitutionContactRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivation;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivationRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionStatus;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersionRepository;

/** Institutional onboarding lifecycle (SRS 4.2). */
@Service
public class InstitutionService {

    private final InstitutionRepository institutionRepository;
    private final InstitutionContactRepository contactRepository;
    private final InstitutionProductActivationRepository activationRepository;
    private final GuaranteeProductRepository productRepository;
    private final GuaranteeProductVersionRepository productVersionRepository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;

    public InstitutionService(InstitutionRepository institutionRepository,
            InstitutionContactRepository contactRepository,
            InstitutionProductActivationRepository activationRepository, GuaranteeProductRepository productRepository,
            GuaranteeProductVersionRepository productVersionRepository, AuthorizationService authorizationService,
            AuditService auditService) {
        this.institutionRepository = institutionRepository;
        this.contactRepository = contactRepository;
        this.activationRepository = activationRepository;
        this.productRepository = productRepository;
        this.productVersionRepository = productVersionRepository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
    }

    /**
     * Registration is available to a self-registering organization and to authorized platform
     * operators. A newly registered institution starts in {@code PENDING_VERIFICATION} and is never
     * granted issuance authority automatically.
     */
    @Transactional
    public InstitutionResponse register(RegisterInstitutionRequest request) {
        AuthenticatedActor actor = AuthenticationSupport.currentActor();
        if (institutionRepository.existsByCodeIgnoreCase(request.code())) {
            throw new NgelpException(ErrorCode.DUPLICATE_REFERENCE,
                    "An institution with this code is already registered");
        }
        Institution institution = new Institution();
        institution.setCode(request.code().trim().toUpperCase());
        institution.setLegalName(request.legalName());
        institution.setTradingName(request.tradingName());
        institution.setInstitutionType(request.institutionType());
        institution.setStatus(InstitutionStatus.PENDING_VERIFICATION);
        institution.setRegistrationNumber(request.registrationNumber());
        institution.setLicenceReference(request.licenceReference());
        if (request.countryCode() != null) {
            institution.setCountryCode(request.countryCode().toUpperCase());
        }
        institution.setRegion(request.region());
        institution.setCity(request.city());
        institution.setAddress(request.address());
        institution.setContactEmail(request.contactEmail());
        institution.setContactPhone(request.contactPhone());
        Institution saved = institutionRepository.save(institution);

        auditService.record(AuditActions.INSTITUTION_REGISTERED, "INSTITUTION", saved.getId(), saved.getCode(),
                saved.getId(), null, Outcome.SUCCESS);
        return InstitutionResponse.from(saved);
    }

    @Transactional
    public InstitutionResponse update(UUID id, UpdateInstitutionRequest request) {
        Institution institution = requireManageable(id);
        if (request.tradingName() != null) {
            institution.setTradingName(request.tradingName());
        }
        if (request.region() != null) {
            institution.setRegion(request.region());
        }
        if (request.city() != null) {
            institution.setCity(request.city());
        }
        if (request.address() != null) {
            institution.setAddress(request.address());
        }
        if (request.contactEmail() != null) {
            institution.setContactEmail(request.contactEmail());
        }
        if (request.contactPhone() != null) {
            institution.setContactPhone(request.contactPhone());
        }
        if (request.dataSharingScope() != null) {
            institution.setDataSharingScope(request.dataSharingScope());
        }
        Institution saved = institutionRepository.save(institution);
        auditService.record(AuditActions.INSTITUTION_UPDATED, "INSTITUTION", saved.getId(), saved.getCode(),
                saved.getId(), null, Outcome.SUCCESS);
        return InstitutionResponse.from(saved);
    }

    @Transactional
    public et.nlt.ngelp.common.api.AckResponse changeStatus(UUID id, InstitutionStatus target, String reason) {
        AuthenticatedActor actor = authorizationService
                .requireActor(AuthenticatedActor.Permissions.INSTITUTION_ACTIVATE);
        Institution institution = institutionRepository.findById(id)
                .orElseThrow(() -> NgelpException.notFound("Institution not found"));
        if (actor.institutionId() != null && !actor.institutionId().equals(id)
                && !authorizationService.hasCrossTenantMandate(actor)) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "Only the owning institution or an authorized operator may change its status");
        }
        InstitutionStatus previous = institution.getStatus();
        if (previous == target) {
            throw NgelpException.invalidTransition("Institution is already " + target);
        }
        assertStatusChangeAllowed(previous, target);
        institution.setStatus(target);
        institution.setStatusReason(reason);
        if (target == InstitutionStatus.ACTIVE) {
            institution.setActivatedAt(Instant.now());
        }
        if (target == InstitutionStatus.SUSPENDED || target == InstitutionStatus.TERMINATED) {
            institution.setSuspendedAt(Instant.now());
        }
        Institution saved = institutionRepository.save(institution);
        auditService.record(AuditActions.INSTITUTION_STATUS_CHANGED, "INSTITUTION", saved.getId(), saved.getCode(),
                target.name(), saved.getId(), null, Outcome.SUCCESS, previous.name(), target.name());
        return et.nlt.ngelp.common.api.AckResponse.of(saved.getCode(), target.name());
    }

    @Transactional(readOnly = true)
    public List<InstitutionResponse> listVisible(InstitutionType type, InstitutionStatus status) {
        AuthenticatedActor actor = AuthenticationSupport.currentActor();
        List<Institution> institutions;
        if (actor.institutionId() != null && !authorizationService.hasCrossTenantMandate(actor)) {
            institutions = institutionRepository.findById(actor.institutionId())
                    .map(List::of).orElseGet(List::of);
        } else {
            institutions = institutionRepository.findAll();
        }
        return institutions.stream()
                .filter(i -> type == null || i.getInstitutionType() == type)
                .filter(i -> status == null || i.getStatus() == status)
                .map(InstitutionResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public InstitutionResponse get(UUID id) {
        return InstitutionResponse.from(requireReadable(id));
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> contacts(UUID id) {
        requireReadable(id);
        return contactRepository.findByInstitutionIdAndActiveTrueOrderByFullName(id).stream().map(ContactResponse::from)
                .toList();
    }

    @Transactional
    public ContactResponse addContact(UUID id, CreateContactRequest request) {
        requireManageable(id);
        InstitutionContact contact = new InstitutionContact();
        contact.setInstitutionId(id);
        contact.setFullName(request.fullName());
        contact.setPosition(request.position());
        contact.setEmail(request.email());
        contact.setPhone(request.phone());
        contact.setContactRole(request.contactRole() == null ? InstitutionContact.ContactRole.GENERAL
                : request.contactRole());
        contact.setAuthorizedSignatory(Boolean.TRUE.equals(request.authorizedSignatory()));
        InstitutionContact saved = contactRepository.save(contact);
        auditService.record("INSTITUTION_CONTACT_ADDED", "INSTITUTION_CONTACT", saved.getId(), saved.getEmail(), id,
                null, Outcome.SUCCESS);
        return ContactResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<ProductActivationResponse> productActivations(UUID id) {
        requireReadable(id);
        return activationRepository.findByInstitutionId(id).stream().map(ProductActivationResponse::from).toList();
    }

    /**
     * Product eligibility activation records an explicit decision with evidence. It never grants
     * issuance authority implicitly and requires an operator or the institution's own administrator.
     */
    @Transactional
    public ProductActivationResponse activateProduct(UUID id, ActivateProductRequest request) {
        requireManageable(id);
        productRepository.findById(request.productId())
                .orElseThrow(() -> NgelpException.notFound("Guarantee product not found"));
        List<GuaranteeProductVersion> effective = productVersionRepository.findEffective(request.productId(),
                java.time.LocalDate.now());
        UUID versionId = effective.isEmpty() ? null : effective.get(0).getId();

        InstitutionProductActivation activation = activationRepository
                .findByInstitutionIdAndProductId(id, request.productId()).orElseGet(() -> {
                    InstitutionProductActivation created = new InstitutionProductActivation();
                    created.setInstitutionId(id);
                    created.setProductId(request.productId());
                    return created;
                });
        activation.setProductVersionId(versionId);
        activation.setEligible(request.eligible());
        activation.setActive(request.active());
        activation.setDecisionReason(request.decisionReason());
        activation.setEvidenceReference(request.evidenceReference());
        AuthenticatedActor actor = AuthenticationSupport.currentActor();
        activation.setApprovedBy(actor.subject());
        activation.setApprovedAt(Instant.now());
        InstitutionProductActivation saved = activationRepository.save(activation);
        auditService.record(AuditActions.INSTITUTION_PRODUCT_ACTIVATED, "INSTITUTION_PRODUCT_ACTIVATION", saved.getId(),
                request.productId().toString(), id, null, Outcome.SUCCESS);
        return ProductActivationResponse.from(saved);
    }

    private Institution requireReadable(UUID id) {
        AuthenticatedActor actor = AuthenticationSupport.currentActor();
        authorizationService.assertPermission(AuthenticatedActor.Permissions.INSTITUTION_READ, actor);
        Institution institution = institutionRepository.findById(id)
                .orElseThrow(() -> NgelpException.notFound("Institution not found"));
        authorizationService.assertInstitutionAccess(institution.getId(), actor);
        return institution;
    }

    private Institution requireManageable(UUID id) {
        AuthenticatedActor actor = AuthorizationSupport.currentManagingActor(authorizationService);
        Institution institution = institutionRepository.findById(id)
                .orElseThrow(() -> NgelpException.notFound("Institution not found"));
        if (actor.institutionId() == null || !actor.institutionId().equals(id)) {
            if (!authorizationService.hasCrossTenantMandate(actor)) {
                throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                        "Only the owning institution or an authorized operator may manage this record");
            }
        }
        return institution;
    }

    private static void assertStatusChangeAllowed(InstitutionStatus from, InstitutionStatus to) {
        boolean allowed = switch (from) {
            case DRAFT -> to == InstitutionStatus.PENDING_VERIFICATION || to == InstitutionStatus.TERMINATED;
            case PENDING_VERIFICATION -> to == InstitutionStatus.VERIFIED || to == InstitutionStatus.TERMINATED;
            case VERIFIED -> to == InstitutionStatus.ACTIVE || to == InstitutionStatus.TERMINATED;
            case ACTIVE -> to == InstitutionStatus.SUSPENDED || to == InstitutionStatus.TERMINATED;
            case SUSPENDED -> to == InstitutionStatus.ACTIVE || to == InstitutionStatus.TERMINATED;
            case TERMINATED -> false;
        };
        if (!allowed) {
            throw NgelpException.invalidTransition("Institution cannot move from " + from + " to " + to);
        }
    }
}