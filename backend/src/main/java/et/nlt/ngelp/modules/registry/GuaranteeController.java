package et.nlt.ngelp.modules.registry;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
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

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.integrations.IdempotencyService;
import et.nlt.ngelp.modules.registry.api.RegistryApi.AmendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.CaseEventResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.DischargeRequestCommand;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ExtendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeDetailResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeStatusHistoryResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeSummary;
import et.nlt.ngelp.modules.registry.api.RegistryApi.GuaranteeVersionResponse;
import et.nlt.ngelp.modules.registry.api.RegistryApi.IssueGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ReleaseRequestCommand;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Guarantee registry and lifecycle API (SRS 4.6, 4.8, 4.10, WP-024, WP-030, WP-031).
 *
 * <p>Approve, issue, amend, extend, release and discharge are explicit commands with their own
 * authorization and idempotency rules; they are never generic status updates.
 */
@RestController
@RequestMapping("/api/v1/guarantees")
@Tag(name = "Guarantees", description = "National guarantee registry, issuance and lifecycle")
public class GuaranteeController {

    private final GuaranteeRegistryService registryService;
    private final GuaranteeQueryService queryService;
    private final IdempotencyService idempotencyService;

    public GuaranteeController(GuaranteeRegistryService registryService, GuaranteeQueryService queryService,
            IdempotencyService idempotencyService) {
        this.registryService = registryService;
        this.queryService = queryService;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping("/issue")
    @Operation(summary = "Register an issuer-confirmed issuance")
    public ResponseEntity<GuaranteeResponse> issue(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody IssueGuaranteeRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "GUARANTEE_ISSUE", idempotencyKey,
                request.applicationId() + "|" + request.issuerGuaranteeNumber(), GuaranteeResponse.class,
                () -> queryService.toResponse(registryService.issue(request)));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @GetMapping
    @Operation(summary = "Search the registry within the caller's authorized institution scope")
    public ResponseEntity<PageResponse<GuaranteeSummary>> list(
            @RequestParam(required = false) et.nlt.ngelp.modules.registry.domain.GuaranteeStatus status,
            @RequestParam(required = false) String guaranteeType,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        var actor = AuthenticationSupport.currentActor();
        return ResponseEntity.ok(queryService.search(actor, status, guaranteeType, search, role,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200),
                        Sort.by(Sort.Direction.DESC, "issueDate", "reference"))));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read a guarantee")
    public ResponseEntity<GuaranteeResponse> get(@PathVariable UUID id) {
        return ResponseEntity.ok(queryService.toResponse(
                registryService.requireAccessible(id, AuthenticatedActor.Permissions.GUARANTEE_READ)));
    }

    @GetMapping("/{id}/detail")
    @Operation(summary = "Read a guarantee with versions, status history and timeline")
    public ResponseEntity<GuaranteeDetailResponse> detail(@PathVariable UUID id) {
        var guarantee = registryService.requireAccessible(id, AuthenticatedActor.Permissions.GUARANTEE_READ);
        return ResponseEntity.ok(queryService.toDetail(guarantee, registryService.versions(id),
                registryService.history(id), registryService.timeline(id)));
    }

    @GetMapping("/{id}/versions")
    @Operation(summary = "Instrument version history")
    public ResponseEntity<List<GuaranteeVersionResponse>> versions(@PathVariable UUID id) {
        registryService.requireAccessible(id, AuthenticatedActor.Permissions.GUARANTEE_READ);
        return ResponseEntity.ok(queryService.toVersionResponses(registryService.versions(id),
                registryService.currentVersionOf(id)));
    }

    @GetMapping("/{id}/timeline")
    @Operation(summary = "Guarantee lifecycle timeline")
    public ResponseEntity<List<CaseEventResponse>> timeline(@PathVariable UUID id) {
        registryService.requireAccessible(id, AuthenticatedActor.Permissions.GUARANTEE_READ);
        return ResponseEntity.ok(queryService.toCaseEvents(registryService.timeline(id)));
    }

    @PostMapping("/{id}/amendments")
    @Operation(summary = "Register an issuer-signed amendment as a new instrument version")
    public ResponseEntity<GuaranteeResponse> amend(@PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AmendGuaranteeRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "GUARANTEE_AMEND", idempotencyKey,
                id + "|" + request.newAmount() + "|" + request.effectiveFrom(), GuaranteeResponse.class,
                () -> queryService.toResponse(registryService.amend(id, request)));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @PostMapping("/{id}/extensions")
    @Operation(summary = "Register an issuer-authorised extension as a new instrument version")
    public ResponseEntity<GuaranteeResponse> extend(@PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody ExtendGuaranteeRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "GUARANTEE_EXTEND", idempotencyKey,
                id + "|" + request.requestedExpiryDate(), GuaranteeResponse.class,
                () -> queryService.toResponse(registryService.extend(id, request)));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @PostMapping("/{id}/release-requests")
    @Operation(summary = "Beneficiary requests release of the guarantee")
    public ResponseEntity<GuaranteeResponse> requestRelease(@PathVariable UUID id,
            @Valid @RequestBody ReleaseRequestCommand command) {
        return ResponseEntity.ok(queryService.toResponse(registryService.requestRelease(id, command)));
    }

    @PostMapping("/{id}/release-confirmations")
    @Operation(summary = "Issuer confirms release")
    public ResponseEntity<GuaranteeResponse> confirmRelease(@PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody ReleaseRequestCommand command) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "GUARANTEE_RELEASE_CONFIRM",
                idempotencyKey, id + "|" + command.issuerConfirmationReference(), GuaranteeResponse.class,
                () -> queryService.toResponse(registryService.confirmRelease(id, command)));
        return ResponseEntity.ok(result.body());
    }

    @PostMapping("/{id}/discharge-confirmations")
    @Operation(summary = "Issuer confirms legal discharge independently of calendar expiry")
    public ResponseEntity<GuaranteeResponse> confirmDischarge(@PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody DischargeRequestCommand command) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "GUARANTEE_DISCHARGE", idempotencyKey,
                id + "|" + command.issuerConfirmationReference(), GuaranteeResponse.class,
                () -> queryService.toResponse(registryService.confirmDischarge(id, command)));
        return ResponseEntity.ok(result.body());
    }

    @PostMapping("/{id}/quarantine")
    @Operation(summary = "Quarantine a guarantee for duplicate/fraud review without invalidating it")
    public ResponseEntity<GuaranteeResponse> quarantine(@PathVariable UUID id,
            @RequestBody java.util.Map<String, String> body) {
        String reason = body.getOrDefault("reason", "Manual review");
        return ResponseEntity.ok(queryService.toResponse(registryService.quarantine(id, reason)));
    }
}