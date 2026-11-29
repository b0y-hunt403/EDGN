package et.nlt.ngelp.modules.claims;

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
import et.nlt.ngelp.modules.claims.domain.ClaimStatus;
import et.nlt.ngelp.modules.integrations.IdempotencyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Claim submission, issuer examination and payment-status exchange (SRS 4.9, 10.6, WP-032). */
@RestController
@RequestMapping("/api/v1/claims")
@Tag(name = "Claims", description = "Demand submission, issuer examination and settlement-status exchange")
public class ClaimController {

    private final ClaimService claimService;
    private final IdempotencyService idempotencyService;

    public ClaimController(ClaimService claimService, IdempotencyService idempotencyService) {
        this.claimService = claimService;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping
    @Operation(summary = "Present a demand against a registered guarantee")
    public ResponseEntity<ClaimResponse> submit(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody SubmitClaimRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "CLAIM_SUBMIT", idempotencyKey,
                request.guaranteeId() + "|" + request.amount(), ClaimResponse.class,
                () -> toResponse(claimService.submit(request.guaranteeId(), request.amount(), request.currency(),
                        request.reason(), request.partial(), request.presentationDeadline())));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @GetMapping
    @Operation(summary = "List claims within the caller's authorized institution scope")
    public ResponseEntity<List<ClaimResponse>> list(@RequestParam(required = false) UUID guaranteeId) {
        var actor = AuthenticationSupport.currentActor();
        if (guaranteeId == null) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(claimService.forGuarantee(guaranteeId).stream().filter(c -> {
            var caller = actor.institutionId();
            return caller != null && (caller.equals(c.getIssuerInstitutionId())
                    || caller.equals(c.getInstitutionId()));
        }).map(ClaimController::toResponse).toList());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read a claim")
    public ResponseEntity<ClaimResponse> get(@PathVariable UUID id) {
        return ResponseEntity.ok(toResponse(
                claimService.requireAccessible(id, et.nlt.ngelp.common.security.AuthenticatedActor.Permissions
                        .CLAIM_READ)));
    }

    @PostMapping("/{id}/transitions")
    @Operation(summary = "Issuer advances the claim lifecycle")
    public ResponseEntity<ClaimResponse> transition(@PathVariable UUID id,
            @Valid @RequestBody TransitionClaimRequest request) {
        return ResponseEntity.ok(toResponse(claimService.transition(id, request.status(), request.note())));
    }

    @PostMapping("/{id}/decision")
    @Operation(summary = "Issuer records the authoritative claim decision")
    public ResponseEntity<ClaimResponse> decide(@PathVariable UUID id, @Valid @RequestBody ClaimDecisionRequest r) {
        return ResponseEntity.ok(
                toResponse(claimService.decide(id, r.decision(), r.approvedAmount(), r.rejectedAmount(),
                        r.reason())));
    }

    @PostMapping("/{id}/payment-status")
    @Operation(summary = "Record issuer-reported payment and settlement status")
    public ResponseEntity<ClaimResponse> paymentStatus(@PathVariable UUID id,
            @Valid @RequestBody PaymentStatusRequest request) {
        return ResponseEntity.ok(toResponse(claimService.recordPaymentStatus(id, request.paymentReference(),
                request.paymentStatus(), request.settledAmount())));
    }

    private static ClaimResponse toResponse(et.nlt.ngelp.modules.claims.domain.Claim claim) {
        return new ClaimResponse(claim.getId(), claim.getReference(), claim.getGuaranteeReference(),
                claim.getGuaranteeVersionNumber(), claim.getIssuerInstitutionId(), claim.getBeneficiaryName(),
                claim.getAmount(), claim.getCurrency(), claim.getReason(), claim.isPartial(), claim.getStatus(),
                claim.getPresentedAt(), claim.getPresentationDeadline(), claim.getDecision(),
                claim.getApprovedAmount(), claim.getRejectedAmount(), claim.getPaymentReference(),
                claim.getPaymentStatus(), claim.getSettledAmount(), claim.getSettlementStatusDate(),
                claim.getDecisionReason(), claim.getDecidedAt());
    }

    public record SubmitClaimRequest(@NotNull UUID guaranteeId,
            @NotNull @DecimalMin("0.01") BigDecimal amount, @NotBlank @Pattern(regexp = "[A-Za-z]{3}") String currency,
            @NotBlank @Size(max = 2000) String reason, boolean partial, Instant presentationDeadline) {
    }

    public record TransitionClaimRequest(@NotNull ClaimStatus status, @Size(max = 1000) String note) {
    }

    public record ClaimDecisionRequest(@NotBlank String decision, BigDecimal approvedAmount,
            BigDecimal rejectedAmount, @Size(max = 2000) String reason) {
    }

    public record PaymentStatusRequest(@NotBlank @Size(max = 160) String paymentReference,
            @NotBlank @Size(max = 30) String paymentStatus, BigDecimal settledAmount) {
    }

    public record ClaimResponse(UUID id, String reference, String guaranteeReference, Integer guaranteeVersion,
            UUID issuerInstitutionId, String beneficiaryName, BigDecimal amount, String currency, String reason,
            boolean partial, ClaimStatus status, Instant presentedAt, Instant presentationDeadline, String decision,
            BigDecimal approvedAmount, BigDecimal rejectedAmount, String paymentReference, String paymentStatus,
            BigDecimal settledAmount, Instant settlementStatusDate, String decisionReason, Instant decidedAt) {
    }
}