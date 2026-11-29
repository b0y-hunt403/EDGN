package et.nlt.ngelp.modules.disputes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import et.nlt.ngelp.modules.disputes.domain.DisputeCase;
import et.nlt.ngelp.modules.disputes.domain.DisputeCaseRepository;
import et.nlt.ngelp.modules.disputes.domain.DisputeDecision;
import et.nlt.ngelp.modules.disputes.domain.DisputeDecisionRepository;
import et.nlt.ngelp.modules.disputes.domain.DisputeStatus;
import et.nlt.ngelp.modules.disputes.domain.DisputeTransitions;
import et.nlt.ngelp.modules.registry.GuaranteeRegistryService;
import et.nlt.ngelp.modules.registry.domain.Guarantee;

/**
 * Guarantee-linked dispute case management (SRS 4.20, 7.1.2, 9.6.1, 12.7.1).
 *
 * <p>A dispute is a controlled case-management workflow layered on top of an existing transaction.
 * It records decisions and required actions; it never modifies, deletes or overwrites the underlying
 * guarantee, claim, payment or settlement record, and it never confers issuer authority.
 */
@Service
public class DisputeService {

    public static final String OBJECT_TYPE = "DISPUTE_CASE";
    private static final int INITIAL_SLA_DAYS = 10;

    private final DisputeCaseRepository caseRepository;
    private final DisputeDecisionRepository decisionRepository;
    private final GuaranteeRegistryService registryService;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;
    private final CaseTimelineService timelineService;
    private final ReferenceGenerator referenceGenerator;

    public DisputeService(DisputeCaseRepository caseRepository, DisputeDecisionRepository decisionRepository,
            GuaranteeRegistryService registryService, AuthorizationService authorizationService,
            AuditService auditService, CaseTimelineService timelineService, ReferenceGenerator referenceGenerator) {
        this.caseRepository = caseRepository;
        this.decisionRepository = decisionRepository;
        this.registryService = registryService;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
        this.timelineService = timelineService;
        this.referenceGenerator = referenceGenerator;
    }

    @Transactional
    public DisputeCase open(UUID guaranteeId, String caseType, String subject, String description, String priority) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_MANAGE);
        Guarantee guarantee = registryService.requireAccessible(guaranteeId,
                AuthenticatedActor.Permissions.GUARANTEE_READ);
        UUID owner = actor.institutionId();
        if (owner == null) {
            throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "Opening a dispute requires an institution-bound identity");
        }

        DisputeCase dispute = new DisputeCase();
        dispute.setCaseNumber(referenceGenerator.disputeReference());
        dispute.setInstitutionId(owner);
        dispute.setCaseType(caseType);
        dispute.setSubject(subject);
        dispute.setDescription(description);
        dispute.setGuaranteeId(guarantee.getId());
        dispute.setGuaranteeReference(guarantee.getReference());
        dispute.setContractReference(guarantee.getContractReference());
        dispute.setProcurementReference(guarantee.getProcurementReference());
        dispute.setApplicantName(guarantee.getApplicantName());
        dispute.setBeneficiaryName(guarantee.getBeneficiaryName());
        dispute.setCounterpartyInstitutionId(actor.institutionId().equals(guarantee.getInstitutionId())
                ? guarantee.getBeneficiaryInstitutionId()
                : guarantee.getInstitutionId());
        dispute.setStatus(DisputeStatus.SUBMITTED);
        dispute.setPriority(priority == null ? "NORMAL" : priority);
        dispute.setInitiatedBy(actor.subject());
        dispute.setOpenedAt(Instant.now());
        dispute.setSlaDueAt(Instant.now().plus(INITIAL_SLA_DAYS, ChronoUnit.DAYS));
        dispute.setGuaranteeAmount(guarantee.getAmount());
        dispute.setOutstandingAmount(guarantee.getOutstandingAmount());
        dispute.setClaimedAmount(guarantee.getClaimedAmount());
        dispute.setSettledAmount(guarantee.getSettledAmount());
        DisputeCase saved = caseRepository.save(dispute);

        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getCaseNumber(), owner,
                "DISPUTE_OPENED", "Dispute case opened", subject, null, DisputeStatus.SUBMITTED.name(), "warning");
        auditService.record(AuditActions.DISPUTE_OPENED, OBJECT_TYPE, saved.getId(), saved.getCaseNumber(), owner,
                guarantee.getProductVersionLabel(), Outcome.SUCCESS);
        return saved;
    }

    @Transactional
    public DisputeCase assign(UUID disputeId, String assigneeSubject) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_MANAGE);
        DisputeCase dispute = requireAccessible(disputeId, actor);
        dispute.setAssignedUserId(assigneeSubject);
        DisputeCase saved = caseRepository.save(dispute);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getCaseNumber(),
                saved.getInstitutionId(), "DISPUTE_ASSIGNED", "Case assigned", "Assigned to " + assigneeSubject,
                saved.getStatus().name(), saved.getStatus().name(), "info");
        return saved;
    }

    @Transactional
    public DisputeCase transition(UUID disputeId, DisputeStatus target, String note) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_MANAGE);
        DisputeCase dispute = requireAccessible(disputeId, actor);
        if (target == DisputeStatus.RESOLVED || target == DisputeStatus.REJECTED
                || target == DisputeStatus.FINAL_DECISION) {
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION,
                    "A decision must be recorded through the dispute decision command, not a status transition");
        }
        DisputeStatus previous = dispute.getStatus();
        DisputeTransitions.assertAllowed(previous, target);
        dispute.setStatus(target);
        if (target == DisputeStatus.CLOSED) {
            dispute.setClosedAt(Instant.now());
        }
        DisputeCase saved = caseRepository.save(dispute);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getCaseNumber(),
                saved.getInstitutionId(), "DISPUTE_TRANSITIONED", previous + " -> " + target, note, previous.name(),
                target.name(), "info");
        auditService.record(AuditActions.DISPUTE_TRANSITIONED, OBJECT_TYPE, saved.getId(), saved.getCaseNumber(),
                saved.getInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    /**
     * Records an authorized decision. Separation of duties is enforced: the initiator of the case may
     * not decide it. The decision is append-only and never mutates the underlying guarantee.
     */
    @Transactional
    public DisputeDecision decide(UUID disputeId, String decision, String reason, String applicablePolicy,
            String responsibleParty, String requiredAction, BigDecimal amountAffected, boolean finalDecision) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_DECIDE);
        DisputeCase dispute = requireAccessible(disputeId, actor);
        if (actor.subject().equals(dispute.getInitiatedBy())) {
            throw new NgelpException(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION,
                    "The party who opened the case may not decide it");
        }
        DisputeStatus from = dispute.getStatus();
        DisputeStatus to = finalDecision ? DisputeStatus.FINAL_DECISION
                : ("REJECTED".equalsIgnoreCase(decision) ? DisputeStatus.REJECTED : DisputeStatus.RESOLVED);
        DisputeTransitions.assertAllowed(from, to);

        DisputeDecision record = new DisputeDecision();
        record.setDisputeCaseId(dispute.getId());
        record.setInstitutionId(dispute.getInstitutionId());
        record.setCaseNumber(dispute.getCaseNumber());
        record.setDecision(decision);
        record.setReason(reason);
        record.setApplicablePolicy(applicablePolicy);
        record.setResponsibleParty(responsibleParty);
        record.setRequiredAction(requiredAction);
        record.setAmountAffected(amountAffected);
        record.setDecidedBy(actor.subject());
        record.setDecidedAt(Instant.now());
        record.setFinalDecision(finalDecision);
        record.setCreatedAt(record.getDecidedAt());
        decisionRepository.findByDisputeCaseIdOrderByDecidedAtAsc(dispute.getId()).stream()
                .filter(DisputeDecision::isFinalDecision).reduce((first, second) -> second)
                .ifPresent(previous -> record.setSupersedesDecisionId(previous.getId()));
        DisputeDecision saved = decisionRepository.save(record);

        dispute.setStatus(to);
        dispute.setDecisionReference(saved.getId().toString());
        if (amountAffected != null) {
            dispute.setOutstandingAmount(amountAffected);
        }
        caseRepository.save(dispute);

        timelineService.record(OBJECT_TYPE, String.valueOf(dispute.getId()), dispute.getCaseNumber(),
                dispute.getInstitutionId(), "DISPUTE_DECIDED", "Decision recorded: " + decision, reason,
                from.name(), to.name(), "success");
        auditService.record(AuditActions.DISPUTE_DECIDED, OBJECT_TYPE, dispute.getId(), dispute.getCaseNumber(),
                dispute.getInstitutionId(), applicablePolicy, Outcome.SUCCESS);
        return saved;
    }

    /** Appeal against an earlier decision. The original decision is never modified. */
    @Transactional
    public DisputeDecision appeal(UUID disputeId, UUID originalDecisionId, String reason,
            BigDecimal amountAffected) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_DECIDE);
        DisputeCase dispute = requireAccessible(disputeId, actor);
        DisputeStatus from = dispute.getStatus();
        DisputeTransitions.assertAllowed(from, DisputeStatus.APPEALED);

        DisputeDecision original = decisionRepository.findById(originalDecisionId)
                .orElseThrow(() -> NgelpException.notFound("Decision not found"));
        if (!original.getDisputeCaseId().equals(dispute.getId())) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Decision does not belong to this case");
        }

        DisputeDecision appeal = new DisputeDecision();
        appeal.setDisputeCaseId(dispute.getId());
        appeal.setInstitutionId(dispute.getInstitutionId());
        appeal.setCaseNumber(dispute.getCaseNumber());
        appeal.setDecision("APPEAL");
        appeal.setReason(reason);
        appeal.setResponsibleParty(actor.subject());
        appeal.setAmountAffected(amountAffected);
        appeal.setDecidedBy(actor.subject());
        appeal.setDecidedAt(Instant.now());
        appeal.setFinalDecision(false);
        appeal.setSupersedesDecisionId(original.getId());
        appeal.setCreatedAt(appeal.getDecidedAt());
        DisputeDecision saved = decisionRepository.save(appeal);

        dispute.setStatus(DisputeStatus.APPEALED);
        caseRepository.save(dispute);
        timelineService.record(OBJECT_TYPE, String.valueOf(dispute.getId()), dispute.getCaseNumber(),
                dispute.getInstitutionId(), "DISPUTE_APPEALED", "Appeal submitted", reason, from.name(),
                DisputeStatus.APPEALED.name(), "warning");
        auditService.record(AuditActions.DISPUTE_APPEALED, OBJECT_TYPE, dispute.getId(), dispute.getCaseNumber(),
                dispute.getInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    @Transactional
    public DisputeCase close(UUID disputeId, String reason) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DISPUTE_MANAGE);
        DisputeCase dispute = requireAccessible(disputeId, actor);
        DisputeStatus previous = dispute.getStatus();
        DisputeTransitions.assertAllowed(previous, DisputeStatus.CLOSED);
        dispute.setStatus(DisputeStatus.CLOSED);
        dispute.setClosedAt(Instant.now());
        DisputeCase saved = caseRepository.save(dispute);
        timelineService.record(OBJECT_TYPE, String.valueOf(saved.getId()), saved.getCaseNumber(),
                saved.getInstitutionId(), "DISPUTE_CLOSED", "Case closed", reason, previous.name(),
                DisputeStatus.CLOSED.name(), "neutral");
        auditService.record(AuditActions.DISPUTE_CLOSED, OBJECT_TYPE, saved.getId(), saved.getCaseNumber(),
                saved.getInstitutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    @Transactional(readOnly = true)
    public DisputeCase requireAccessible(UUID disputeId, AuthenticatedActor actor) {
        DisputeCase dispute = caseRepository.findOneByTenant(actor.institutionId(), disputeId);
        if (dispute == null) {
            dispute = caseRepository.findById(disputeId).orElseThrow(() -> NgelpException.notFound("Dispute not found"));
            UUID caller = actor.institutionId();
            boolean counterparty = caller != null && caller.equals(dispute.getCounterpartyInstitutionId());
            if (!counterparty && !(caller == null && authorizationService.hasCrossTenantMandate(actor))) {
                throw new NgelpException(ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                        "The requested dispute belongs to a different institution");
            }
        }
        return dispute;
    }

    @Transactional(readOnly = true)
    public List<DisputeDecision> decisions(UUID disputeId) {
        return decisionRepository.findByDisputeCaseIdOrderByDecidedAtAsc(disputeId);
    }

    @Transactional(readOnly = true)
    public List<DisputeCase> forGuarantee(UUID guaranteeId) {
        return caseRepository.findByGuaranteeIdOrderByOpenedAtDesc(guaranteeId);
    }
}