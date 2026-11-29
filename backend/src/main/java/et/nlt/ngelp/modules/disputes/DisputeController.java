package et.nlt.ngelp.modules.disputes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.disputes.domain.DisputeDecision;
import et.nlt.ngelp.modules.disputes.domain.DisputeStatus;
import et.nlt.ngelp.modules.integrations.IdempotencyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Dispute case management (SRS 4.20, 6.8.1, 12.7.1, WP-035). */
@RestController
@RequestMapping("/api/v1/disputes")
@Tag(name = "Disputes", description = "Guarantee-linked dispute case management")
public class DisputeController {

    private final DisputeService disputeService;
    private final IdempotencyService idempotencyService;

    public DisputeController(DisputeService disputeService, IdempotencyService idempotencyService) {
        this.disputeService = disputeService;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping
    @Operation(summary = "Open a dispute linked to a guarantee")
    public ResponseEntity<DisputeResponse> open(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody OpenDisputeRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "DISPUTE_OPEN", idempotencyKey,
                request.guaranteeId() + "|" + request.subject(), DisputeResponse.class,
                () -> toResponse(disputeService.open(request.guaranteeId(), request.caseType(), request.subject(),
                        request.description(), request.priority())));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @GetMapping
    @Operation(summary = "List dispute cases visible to the caller")
    public ResponseEntity<List<DisputeResponse>> list(@RequestParam(required = false) UUID guaranteeId) {
        var actor = AuthenticationSupport.currentActor();
        var cases = guaranteeId == null ? List.<et.nlt.ngelp.modules.disputes.domain.DisputeCase>of()
                : disputeService.forGuarantee(guaranteeId);
        return ResponseEntity.ok(cases.stream()
                .filter(c -> canRead(c, actor))
                .map(DisputeController::toResponse)
                .toList());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read a dispute case")
    public ResponseEntity<DisputeDetailResponse> get(@PathVariable UUID id) {
        var actor = AuthenticationSupport.currentActor();
        var dispute = disputeService.requireAccessible(id, actor);
        return ResponseEntity.ok(new DisputeDetailResponse(toResponse(dispute),
                disputeService.decisions(id).stream().map(DecisionResponse::from).toList()));
    }

    @PostMapping("/{id}/transitions")
    @Operation(summary = "Advance the case through the configured workflow")
    public ResponseEntity<DisputeResponse> transition(@PathVariable UUID id,
            @Valid @RequestBody TransitionRequest request) {
        return ResponseEntity.ok(toResponse(disputeService.transition(id, request.status(), request.note())));
    }

    @PostMapping("/{id}/assignment")
    @Operation(summary = "Assign or reassign the case")
    public ResponseEntity<DisputeResponse> assign(@PathVariable UUID id,
            @Valid @RequestBody AssignRequest request) {
        return ResponseEntity.ok(toResponse(disputeService.assign(id, request.assignee())));
    }

    @PostMapping("/{id}/decision")
    @Operation(summary = "Record an authorized decision (separation of duties enforced)")
    public ResponseEntity<DecisionResponse> decide(@PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody DecisionRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "DISPUTE_DECIDE", idempotencyKey,
                id + "|" + request.decision(), DecisionResponse.class,
                () -> DecisionResponse.from(disputeService.decide(id, request.decision(), request.reason(),
                        request.applicablePolicy(), request.responsibleParty(), request.requiredAction(),
                        request.amountAffected(), request.finalDecision())));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @PostMapping("/{id}/appeals")
    @Operation(summary = "Submit an appeal; the original decision is preserved")
    public ResponseEntity<DecisionResponse> appeal(@PathVariable UUID id, @Valid @RequestBody AppealRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(DecisionResponse.from(
                disputeService.appeal(id, request.decisionId(), request.reason(), request.amountAffected())));
    }

    @PostMapping("/{id}/closure")
    @Operation(summary = "Close the case")
    public ResponseEntity<DisputeResponse> close(@PathVariable UUID id, @RequestBody CloseRequest request) {
        return ResponseEntity.ok(toResponse(disputeService.close(id, request.reason())));
    }

    private static boolean canRead(et.nlt.ngelp.modules.disputes.domain.DisputeCase dispute,
            AuthenticatedActor actor) {
        var caller = actor.institutionId();
        if (caller == null) {
            return actor.hasAnyRole(AuthenticatedActor.Roles.PLATFORM_OPERATOR,
                    AuthenticatedActor.Roles.PLATFORM_AUDITOR, AuthenticatedActor.Roles.REGULATOR);
        }
        return caller.equals(dispute.getInstitutionId()) || caller.equals(dispute.getCounterpartyInstitutionId());
    }

    private static DisputeResponse toResponse(et.nlt.ngelp.modules.disputes.domain.DisputeCase dispute) {
        return new DisputeResponse(dispute.getId(), dispute.getCaseNumber(), dispute.getCaseType(),
                dispute.getSubject(), dispute.getGuaranteeReference(), dispute.getClaimReference(),
                dispute.getContractReference(), dispute.getStatus(), dispute.getPriority(), dispute.getAssignedUserId(),
                dispute.getInitiatedBy(), dispute.getOpenedAt(), dispute.getSlaDueAt(), dispute.getClosedAt(),
                dispute.getGuaranteeAmount(), dispute.getClaimedAmount(), dispute.getSettledAmount(),
                dispute.getOutstandingAmount(), dispute.getEvidenceCount());
    }

    public record OpenDisputeRequest(@NotNull UUID guaranteeId, @NotBlank @Size(max = 60) String caseType,
            @NotBlank @Size(max = 300) String subject, @Size(max = 4000) String description,
            @Size(max = 20) String priority) {
    }

    public record TransitionRequest(@NotNull DisputeStatus status, @Size(max = 1000) String note) {
    }

    public record AssignRequest(@NotBlank @Size(max = 160) String assignee) {
    }

    public record DecisionRequest(@NotBlank @Size(max = 60) String decision, @NotBlank @Size(max = 2000) String reason,
            @Size(max = 250) String applicablePolicy, @Size(max = 250) String responsibleParty,
            @Size(max = 1000) String requiredAction, BigDecimal amountAffected, boolean finalDecision) {
    }

    public record AppealRequest(@NotNull UUID decisionId, @NotBlank @Size(max = 2000) String reason,
            BigDecimal amountAffected) {
    }

    public record CloseRequest(@NotBlank @Size(max = 1000) String reason) {
    }

    public record DisputeResponse(UUID id, String caseNumber, String caseType, String subject, String guaranteeReference,
            String claimReference, String contractReference, DisputeStatus status, String priority,
            String assignedUserId, String initiatedBy, Instant openedAt, Instant slaDueAt, Instant closedAt,
            BigDecimal guaranteeAmount, BigDecimal claimedAmount, BigDecimal settledAmount,
            BigDecimal outstandingAmount, int evidenceCount) {
    }

    public record DisputeDetailResponse(DisputeResponse dispute, java.util.List<DecisionResponse> decisions) {
    }

    public record DecisionResponse(UUID id, String decision, String reason, String applicablePolicy,
            String responsibleParty, String requiredAction, BigDecimal amountAffected, String decidedBy,
            Instant decidedAt, boolean finalDecision, UUID supersedesDecisionId) {

        static DecisionResponse from(DisputeDecision d) {
            return new DecisionResponse(d.getId(), d.getDecision(), d.getReason(), d.getApplicablePolicy(),
                    d.getResponsibleParty(), d.getRequiredAction(), d.getAmountAffected(), d.getDecidedBy(),
                    d.getDecidedAt(), d.isFinalDecision(), d.getSupersedesDecisionId());
        }
    }
}