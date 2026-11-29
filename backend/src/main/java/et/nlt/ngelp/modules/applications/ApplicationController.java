package et.nlt.ngelp.modules.applications;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ApplicationResponse;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.ApplicationSummary;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.CreateApplicationRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.InformationRequestRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.InformationResponseRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.TransitionApplicationRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.UpdateApplicationRequest;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.integrations.IdempotencyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Guarantee application API (SRS 4.4, 4.5, 10.3, WP-021).
 *
 * <p>Every mutating endpoint requires an {@code Idempotency-Key} so that a retried submission can
 * never create a duplicate application or a duplicate issuer routing.
 */
@RestController
@RequestMapping("/api/v1/applications")
@Tag(name = "Applications", description = "Guarantee application lifecycle and issuer review workflow")
public class ApplicationController {

    private final ApplicationService applicationService;
    private final ApplicationQueryService queryService;
    private final IdempotencyService idempotencyService;
    private final InstitutionRepository institutionRepository;

    public ApplicationController(ApplicationService applicationService, ApplicationQueryService queryService,
            IdempotencyService idempotencyService, InstitutionRepository institutionRepository) {
        this.applicationService = applicationService;
        this.queryService = queryService;
        this.idempotencyService = idempotencyService;
        this.institutionRepository = institutionRepository;
    }

    @GetMapping
    @Operation(summary = "Search applications within the caller's authorized institution scope")
    public ResponseEntity<PageResponse<ApplicationSummary>> list(
            @RequestParam(required = false) ApplicationStatus status,
            @RequestParam(required = false) String reference,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        var actor = AuthenticationSupport.currentActor();
        return ResponseEntity.ok(queryService.search(actor, status, reference, search, role,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200),
                        Sort.by(Sort.Direction.DESC, "createdAt"))));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read an application")
    public ResponseEntity<ApplicationResponse> get(@PathVariable UUID id) {
        return ResponseEntity.ok(queryService.toResponse(applicationService.requireAccessible(id)));
    }

    @PostMapping
    @Operation(summary = "Create an application draft")
    public ResponseEntity<ApplicationResponse> create(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateApplicationRequest request) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "APPLICATION_CREATE", idempotencyKey,
                request.productCode() + "|" + request.issuerInstitutionId() + "|" + request.amount(), ApplicationResponse.class,
                () -> queryService.toResponse(applicationService.create(request)));
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.body());
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update a draft or returned application")
    public ResponseEntity<ApplicationResponse> update(@PathVariable UUID id,
            @Valid @RequestBody UpdateApplicationRequest request) {
        return ResponseEntity.ok(queryService.toResponse(applicationService.update(id, request)));
    }

    @PostMapping("/{id}/submit")
    @Operation(summary = "Submit the application to the selected issuer")
    public ResponseEntity<ApplicationResponse> submit(
            @PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        var actor = AuthenticationSupport.currentActor();
        var result = idempotencyService.execute(actor.institutionId(), "APPLICATION_SUBMIT", idempotencyKey,
                id.toString(), ApplicationResponse.class,
                () -> queryService.toResponse(applicationService.submit(id)));
        return ResponseEntity.ok(result.body());
    }

    @PostMapping("/{id}/withdraw")
    @Operation(summary = "Withdraw the application")
    public ResponseEntity<ApplicationResponse> withdraw(@PathVariable UUID id,
            @RequestBody(required = false) java.util.Map<String, String> body) {
        String reason = body == null ? "Withdrawn by applicant" : body.getOrDefault("reason", "Withdrawn by applicant");
        return ResponseEntity.ok(queryService.toResponse(applicationService.withdraw(id, reason)));
    }

    @PostMapping("/{id}/review/start")
    @Operation(summary = "Issuer starts review and opens the maker stage")
    public ResponseEntity<ReviewResponse> startReview(@PathVariable UUID id) {
        var result = applicationService.startReview(id);
        return ResponseEntity.ok(new ReviewResponse(queryService.toResponse(result.application()),
                result.approvalTaskId()));
    }

    @PostMapping("/{id}/review/transition")
    @Operation(summary = "Issuer records a workflow transition (recommend / return / reject)")
    public ResponseEntity<ApplicationResponse> transition(@PathVariable UUID id,
            @Valid @RequestBody TransitionApplicationRequest request) {
        var result = applicationService.decide(id, request.targetStatus(), request.reason(),
                request.issuerDecisionReference());
        return ResponseEntity.ok(queryService.toResponse(result.application()));
    }

    @PostMapping("/{id}/review/stage")
    @Operation(summary = "Open the next maker-checker-approver stage")
    public ResponseEntity<StageResponse> openStage(@PathVariable UUID id,
            @Valid @RequestBody StageRequest request) {
        UUID taskId = applicationService.openStage(id, request.stage(), request.reason());
        return ResponseEntity.status(HttpStatus.CREATED).body(new StageResponse(taskId, request.stage().name()));
    }

    @PostMapping("/{id}/information-requests")
    @Operation(summary = "Issuer requests further information")
    public ResponseEntity<ApplicationResponse> requestInformation(@PathVariable UUID id,
            @Valid @RequestBody InformationRequestRequest request) {
        return ResponseEntity.ok(
                queryService.toResponse(applicationService.requestInformation(id, request)));
    }

    @PostMapping("/{id}/information-responses")
    @Operation(summary = "Applicant responds to an information request")
    public ResponseEntity<ApplicationResponse> respond(@PathVariable UUID id,
            @Valid @RequestBody InformationResponseRequest request) {
        return ResponseEntity
                .ok(queryService.toResponse(applicationService.respondToInformationRequest(id, request)));
    }

    @GetMapping("/{id}/timeline")
    @Operation(summary = "Application lifecycle timeline")
    public ResponseEntity<List<TimelineEntry>> timeline(@PathVariable UUID id) {
        applicationService.requireAccessible(id);
        return ResponseEntity.ok(queryService.timeline(id));
    }

    public record ReviewResponse(ApplicationResponse application, UUID approvalTaskId) {
    }

    public record StageResponse(UUID approvalTaskId, String stage) {
    }

    public record StageRequest(@jakarta.validation.constraints.NotNull et.nlt.ngelp.modules.approvals.domain.ApprovalStage stage,
            String reason) {
    }

    public record TimelineEntry(String eventType, String title, String description, String actorLabel,
            String fromStatus, String toStatus, java.time.Instant occurredAt, String tone) {
    }
}