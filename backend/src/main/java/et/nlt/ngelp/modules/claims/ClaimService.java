package et.nlt.ngelp.modules.claims;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.common.util.ReferenceGenerator;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.audit.CaseTimelineService;
import et.nlt.ngelp.modules.claims.domain.Claim;
import et.nlt.ngelp.modules.claims.domain.ClaimRepository;
import et.nlt.ngelp.modules.claims.domain.ClaimStatus;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.registry.domain.GuaranteeTransitions;

/**
 * Claim submission, issuer examination and payment-status exchange (SRS 4.9, 10.6, 11.8).
 *
 * <p>NGELP records demands, issuer examination outcomes and issuer-reported settlement status. It
 * never decides a claim and never executes or holds issuer funds.
 */
@Service
public class ClaimService {

    public static final String OBJECT_TYPE = "CLAIM";

    private final ClaimRepository claimRepository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;
    private final CaseTimelineService timelineService;
    private final ReferenceGenerator referenceGenerator;
    private final GuaranteeAccess guaranteeAccess;

    public ClaimService(ClaimRepository claimRepository, AuthorizationService authorizationService,
            AuditService auditService, CaseTimelineService timelineService, ReferenceGenerator referenceGenerator,
            GuaranteeAccess guaranteeAccess) {
        this.claimRepository = claimRepository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
        this.timelineService = timelineService;
        this.referenceGenerator = referenceGenerator;
        this.guaranteeAccess = guaranteeAccess;
    }

    /** Registers a demand against a specific instrument version. */
    @Transactional
    public Claim submit(UUID guaranteeId, BigDecimal amount, String currency, String reason, boolean partial,
            Instant presentationDeadline) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.CLAIM_SUBMIT);
        Guarantee guarantee = guaranteeAccess.requireAccessible(guaranteeId,
                AuthenticatedActor.Permissions.CLAIM_READ);
        if (guarantee.getBeneficiaryInstitutionId() == null
                || !guarantee.getBeneficiaryInstitutionId().equals(actor.institutionId())) {
            throw new NgelpException(ErrorCode.OBJECT_ACCESS_DENIED,
                    "Only the designated beneficiary may present a demand against this guarantee");
        }
        if (guarantee.getStatus() == GuaranteeStatus.RELEASED || guarantee.getStatus() == GuaranteeStatus.DISCHARGED
                || guarantee.getStatus() == GuaranteeStatus.CLOSED
                || guarantee.getStatus() == GuaranteeStatus.CANCELLED) {
            throw NgelpException.invalidTransition(
                    "A " + guarantee.getStatus() + " guarantee cannot accept a new demand");
        }
        if (!guarantee.getCurrency().equalsIgnoreCase(currency)) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Demand currency must match the instrument currency");
        }
        if (amount == null || amount.signum() <= 0) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Demand amount must be greater than zero");
        }
        BigDecimal available = guarantee.getOutstandingAmount().subtract(
                guarantee.getSettledAmount() == null ? BigDecimal.ZERO : guarantee.getSettledAmount());
        if (amount.compareTo(available) > 0) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Demand amount exceeds the outstanding guaranteed amount of " + available.toPlainString() + " "
                            + guarantee.getCurrency());
        }

        Claim claim = new Claim();
        claim.setReference(referenceGenerator.claimReference());
        claim.setInstitutionId(guarantee.getBeneficiaryInstitutionId());
        claim.setGuaranteeId(guarantee.getId());
        claim.setGuaranteeReference(guarantee.getReference());
        claim.setGuaranteeVersionNumber(guarantee.getCurrentVersion());
        claim.setIssuerInstitutionId(guarantee.getInstitutionId());
        claim.setBeneficiaryName(guarantee.getBeneficiaryName());
        claim.setApplicantName(guarantee.getApplicantName());
        claim.setAmount(amount);
        claim.setCurrency(currency.toUpperCase());
        claim.setReason(reason);
        claim.setPartial(partial);
        claim.setPresentationDeadline(presentationDeadline);
        claim.setPresentedAt(Instant.now());
        claim.setStatus(ClaimStatus.SUBMITTED);
        Claim saved = claimRepository.save(claim);

        markGuaranteeUnderClaim(guarantee);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                guarantee.getInstitutionId(), "CLAIM_SUBMITTED", "Demand presented",
                amount.toPlainString() + " " + currency, null, ClaimStatus.SUBMITTED.name(), "warning");
        auditService.record(AuditActions.CLAIM_SUBMITTED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                guarantee.getInstitutionId(), guarantee.getProductVersionLabel(), Outcome.SUCCESS);
        return saved;
    }

    /** Issuer-side examination lifecycle. */
    @Transactional
    public Claim transition(UUID claimId, ClaimStatus target, String note) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.CLAIM_DECIDE);
        Claim claim = requireIssuerClaim(claimId, actor);
        if (claim.getStatus() == target) {
            throw NgelpException.invalidTransition("Claim is already " + target);
        }
        if (!isTransitionAllowed(claim.getStatus(), target)) {
            throw NgelpException.invalidTransition(
                    "Claim cannot move from " + claim.getStatus() + " to " + target);
        }
        ClaimStatus previous = claim.getStatus();
        claim.setStatus(target);
        claim.setAssignedUserId(actor.subject());
        Claim saved = claimRepository.save(claim);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                claim.getIssuerInstitutionId(), "CLAIM_STATUS_CHANGED", previous + " -> " + target, note,
                previous.name(), target.name(), toneFor(target));
        auditService.record("CLAIM_STATUS_CHANGED", OBJECT_TYPE, saved.getId(), saved.getReference(),
                claim.getIssuerInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    /** Records the issuer's authoritative claim decision. */
    @Transactional
    public Claim decide(UUID claimId, String decision, BigDecimal approvedAmount, BigDecimal rejectedAmount,
            String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.CLAIM_DECIDE);
        Claim claim = requireIssuerClaim(claimId, actor);
        if (claim.getStatus() == ClaimStatus.SETTLED || claim.getStatus() == ClaimStatus.REJECTED) {
            throw NgelpException.invalidTransition("Claim is already closed");
        }
        boolean approve = !"REJECTED".equalsIgnoreCase(decision);
        BigDecimal approved = approve ? (approvedAmount == null ? claim.getAmount() : approvedAmount)
                : BigDecimal.ZERO;
        if (approved.compareTo(claim.getAmount()) > 0) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED,
                    "Approved amount cannot exceed the presented demand");
        }
        claim.setDecision(decision);
        claim.setApprovedAmount(approved);
        claim.setRejectedAmount(rejectedAmount == null ? claim.getAmount().subtract(approved) : rejectedAmount);
        claim.setDecisionReason(reason);
        claim.setDecidedAt(Instant.now());
        claim.setDecidedBy(actor.subject());
        claim.setStatus(approve
                ? (claim.isPartial() || approved.compareTo(claim.getAmount()) < 0 ? ClaimStatus.PARTIALLY_APPROVED
                        : ClaimStatus.APPROVED)
                : ClaimStatus.REJECTED);
        Claim saved = claimRepository.save(claim);

        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                claim.getIssuerInstitutionId(), "CLAIM_DECIDED", "Issuer decision: " + decision, reason, null,
                saved.getStatus().name(), approve ? "success" : "danger");
        auditService.record(AuditActions.CLAIM_DECIDED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                claim.getIssuerInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    /**
     * Records an issuer-reported payment/settlement status. NGELP records the reference and status
     * only; it never executes payment (SRS 6.6, 11.8).
     */
    @Transactional
    public Claim recordPaymentStatus(UUID claimId, String paymentReference, String paymentStatus,
            BigDecimal settledAmount) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.CLAIM_DECIDE);
        Claim claim = requireIssuerClaim(claimId, actor);
        if (claim.getStatus() != ClaimStatus.APPROVED && claim.getStatus() != ClaimStatus.PARTIALLY_APPROVED
                && claim.getStatus() != ClaimStatus.PAYMENT_PENDING
                && claim.getStatus() != ClaimStatus.PARTIALLY_SETTLED) {
            throw NgelpException.invalidTransition(
                    "Payment status can only be recorded for an approved claim");
        }
        claim.setPaymentReference(paymentReference);
        claim.setPaymentStatus(paymentStatus);
        claim.setSettledAmount(settledAmount);
        claim.setSettlementStatusDate(Instant.now());
        ClaimStatus next = switch (paymentStatus == null ? "" : paymentStatus.toUpperCase()) {
            case "COMPLETED" -> ClaimStatus.SETTLED;
            case "PARTIAL" -> ClaimStatus.PARTIALLY_SETTLED;
            case "REJECTED", "REVERSED" -> ClaimStatus.EXCEPTION;
            default -> ClaimStatus.PAYMENT_PENDING;
        };
        claim.setStatus(next);
        Claim saved = claimRepository.save(claim);
        auditService.record(AuditActions.CLAIM_PAYMENT_RECORDED, OBJECT_TYPE, saved.getId(), saved.getReference(),
                claim.getIssuerInstitutionId(), null, Outcome.SUCCESS);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getReference(),
                claim.getIssuerInstitutionId(), "PAYMENT_STATUS", "Payment status: " + paymentStatus,
                "Reference " + paymentReference, null, next.name(), "info");
        return saved;
    }

    @Transactional(readOnly = true)
    public Claim requireAccessible(UUID claimId, String permission) {
        AuthenticatedActor actor = authorizationService.requireActor(permission);
        Claim claim = claimRepository.findOneByTenant(actor.institutionId(), claimId);
        if (claim == null) {
            claim = claimRepository.findById(claimId)
                    .orElseThrow(() -> NgelpException.notFound("Claim not found"));
            if (actor.institutionId() == null && !authorizationService.hasCrossTenantMandate(actor)) {
                throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                        "No readable institution scope for this identity");
            }
            if (actor.institutionId() != null && !actor.institutionId().equals(claim.getIssuerInstitutionId())) {
                throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                        "The requested claim belongs to a different institution");
            }
        }
        return claim;
    }

    private Claim requireIssuerClaim(UUID claimId, AuthenticatedActor actor) {
        Claim claim = claimRepository.findById(claimId).orElseThrow(() -> NgelpException.notFound("Claim not found"));
        if (actor.institutionId() == null || !actor.institutionId().equals(claim.getIssuerInstitutionId())) {
            throw new NgelpException(ErrorCode.ISSUER_AUTHORITY_REQUIRED,
                    "Only the responsible issuer may examine or decide this claim");
        }
        return claim;
    }

    private void markGuaranteeUnderClaim(Guarantee guarantee) {
        if (GuaranteeTransitions.isAllowed(guarantee.getStatus(), GuaranteeStatus.UNDER_CLAIM)) {
            guarantee.setStatus(GuaranteeStatus.UNDER_CLAIM);
            guaranteeAccess.save(guarantee);
        }
    }

    private static boolean isTransitionAllowed(ClaimStatus from, ClaimStatus to) {
        return switch (from) {
            case SUBMITTED -> to == ClaimStatus.ACKNOWLEDGED || to == ClaimStatus.UNDER_REVIEW
                    || to == ClaimStatus.WITHDRAWN || to == ClaimStatus.EXCEPTION;
            case ACKNOWLEDGED, UNDER_REVIEW -> to == ClaimStatus.INFORMATION_REQUESTED
                    || to == ClaimStatus.APPROVED || to == ClaimStatus.PARTIALLY_APPROVED
                    || to == ClaimStatus.REJECTED || to == ClaimStatus.EXCEPTION;
            case INFORMATION_REQUESTED -> to == ClaimStatus.UNDER_REVIEW || to == ClaimStatus.EXCEPTION;
            case APPROVED, PARTIALLY_APPROVED -> to == ClaimStatus.PAYMENT_PENDING
                    || to == ClaimStatus.PARTIALLY_SETTLED || to == ClaimStatus.SETTLED;
            case PAYMENT_PENDING, PARTIALLY_SETTLED -> to == ClaimStatus.SETTLED || to == ClaimStatus.EXCEPTION;
            case EXCEPTION -> to == ClaimStatus.UNDER_REVIEW || to == ClaimStatus.SETTLED;
            case REJECTED, SETTLED, WITHDRAWN -> false;
        };
    }

    private static String toneFor(ClaimStatus status) {
        return switch (status) {
            case APPROVED, SETTLED -> "success";
            case REJECTED, EXCEPTION -> "danger";
            case UNDER_REVIEW, INFORMATION_REQUESTED -> "warning";
            default -> "neutral";
        };
    }

    @Transactional(readOnly = true)
    public List<Claim> forGuarantee(UUID guaranteeId) {
        return claimRepository.findByGuaranteeIdOrderByCreatedAtDesc(guaranteeId);
    }
}