package et.nlt.ngelp.modules.approvals;

import java.math.BigDecimal;
import java.time.Instant;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.modules.approvals.domain.ApprovalDecisionType;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTask;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskStatus;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Approval work queues and decisions (SRS 10.9, WP-022). */
@RestController
@RequestMapping("/api/v1/approvals")
@Tag(name = "Approvals", description = "Maker-checker-approver work queues and decisions")
public class ApprovalController {

    private final ApprovalService approvalService;
    private final ApprovalQueryService queryService;

    public ApprovalController(ApprovalService approvalService, ApprovalQueryService queryService) {
        this.approvalService = approvalService;
        this.queryService = queryService;
    }

    @GetMapping
    @Operation(summary = "List approval tasks visible to the caller")
    public ResponseEntity<PageResponse<ApprovalTaskResponse>> list(
            @RequestParam(required = false) ApprovalTaskType taskType,
            @RequestParam(required = false) ApprovalTaskStatus status,
            @RequestParam(required = false) ApprovalStage stage,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        var actor = AuthenticationSupport.currentActor();
        return ResponseEntity.ok(queryService.search(actor, taskType, status, stage,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200),
                        Sort.by(Sort.Direction.DESC, "createdAt"))));
    }

    @PostMapping("/{taskId}/decision")
    @Operation(summary = "Record approve / reject / return on an approval task")
    public ResponseEntity<ApprovalTaskResponse> decide(@PathVariable UUID taskId,
            @Valid @RequestBody DecisionRequest request) {
        ApprovalTask task = approvalService.decide(taskId, request.decision(), request.reason());
        return ResponseEntity.ok(queryService.toResponse(task));
    }

    @GetMapping("/chains/{objectType}/{objectId}")
    @Operation(summary = "Approval history for one controlled action")
    public ResponseEntity<List<ApprovalTaskResponse>> chain(@PathVariable String objectType,
            @PathVariable String objectId) {
        return ResponseEntity.ok(queryService.toResponses(approvalService.chain(objectType, UUID.fromString(objectId))));
    }

    public record DecisionRequest(@NotNull ApprovalDecisionType decision, @Size(max = 1000) String reason) {
    }

    public record ApprovalTaskResponse(UUID id, String reference, ApprovalTaskType taskType, ApprovalStage stage,
            ApprovalTaskStatus status, String objectType, String objectId, String objectReference,
            String requiredRole, BigDecimal amount, String currency, String ruleVersion, Instant dueAt,
            String preparedByUserId, String decidedByUserId, Instant decidedAt, ApprovalDecisionType decision,
            String decisionReason, Instant createdAt) {

        static ApprovalTaskResponse from(ApprovalTask task) {
            return new ApprovalTaskResponse(task.getId(), task.getReference(), task.getTaskType(), task.getStage(),
                    task.getStatus(), task.getObjectType(), task.getObjectId(), task.getObjectReference(),
                    task.getRequiredRole(), task.getAmount(), task.getCurrency(), task.getRuleVersion(),
                    task.getDueAt(), task.getPreparedByUserId(), task.getDecidedByUserId(), task.getDecidedAt(),
                    task.getDecision(), task.getDecisionReason(), task.getCreatedAt());
        }
    }
}