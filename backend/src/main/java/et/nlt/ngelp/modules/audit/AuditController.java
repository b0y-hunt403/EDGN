package et.nlt.ngelp.modules.audit;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthenticationContext;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.audit.domain.AuditEvent;
import et.nlt.ngelp.modules.audit.domain.AuditEventRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.persistence.criteria.Predicate;

/**
 * Authorized audit search and evidence retrieval (SRS 4.15, 9.6, WP-034). Access to audit evidence is
 * itself audited.
 */
@RestController
@RequestMapping("/api/v1/audit")
@Tag(name = "Audit", description = "Immutable audit trail search and integrity verification")
public class AuditController {

    private final AuditEventRepository repository;
    private final AuditService auditService;
    private final AuditQueryAuthorizer authorizer;

    public AuditController(AuditEventRepository repository, AuditService auditService,
            AuditQueryAuthorizer authorizer) {
        this.repository = repository;
        this.auditService = auditService;
        this.authorizer = authorizer;
    }

    @GetMapping("/events")
    @Operation(summary = "Search audit events within the caller's authorized institution scope")
    public ResponseEntity<PageResponse<AuditEventResponse>> search(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String objectType,
            @RequestParam(required = false) String objectId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(required = false) String correlationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {

        AuthenticatedActor actor = AuthenticationContext.current();
        List<UUID> allowedInstitutions = authorizer.allowedInstitutionScope(actor,
                AuthenticatedActor.Permissions.AUDIT_READ);

        Specification<AuditEvent> spec = (root, query, cb) -> {
            List<Predicate> predicates = new java.util.ArrayList<>();
            if (!allowedInstitutions.isEmpty()) {
                // Institution-scoped reader: tenant predicate is mandatory.
                predicates.add(root.get("institutionId").in(allowedInstitutions));
            }
            if (action != null && !action.isBlank()) {
                predicates.add(cb.equal(root.get("action"), action.trim().toUpperCase()));
            }
            if (objectType != null && !objectType.isBlank()) {
                predicates.add(cb.equal(root.get("objectType"), objectType.trim().toUpperCase()));
            }
            if (objectId != null && !objectId.isBlank()) {
                predicates.add(cb.equal(root.get("objectId"), objectId.trim()));
            }
            if (correlationId != null && !correlationId.isBlank()) {
                predicates.add(cb.equal(root.get("correlationId"), correlationId.trim()));
            }
            if (from != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("occurredAt"), from));
            }
            if (to != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("occurredAt"), to));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        PageRequest pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200),
                Sort.by(Sort.Direction.DESC, "sequenceNo"));
        Page<AuditEvent> result = repository.findAll(spec, pageable);

        auditService.record(AuditActions.AUDIT_SEARCHED, "AUDIT_EVENT", null, null,
                actor.institutionId(), null, Outcome.SUCCESS);
        return ResponseEntity.ok(PageResponse.from(result, AuditEventResponse::from));
    }

    @GetMapping("/integrity")
    @Operation(summary = "Verify the tamper-evident audit hash chain")
    public ResponseEntity<IntegrityResponse> integrity() {
        long brokenAt = auditService.verifyIntegrity();
        return ResponseEntity
                .ok(new IntegrityResponse(brokenAt == 0, brokenAt, brokenAt == 0 ? null : "HASH_CHAIN_BROKEN"));
    }

    public record AuditEventResponse(
            String sequence,
            String actorId,
            String actorRoles,
            UUID institutionId,
            String action,
            String objectType,
            String objectId,
            String objectReference,
            String outcome,
            String ruleVersion,
            Instant occurredAt,
            String correlationId,
            String entryHash) {

        static AuditEventResponse from(AuditEvent event) {
            return new AuditEventResponse(String.valueOf(event.getSequenceNo()), event.getActorId(),
                    event.getActorRoles(), event.getInstitutionId(), event.getAction(), event.getObjectType(),
                    event.getObjectId(), event.getObjectReference(), event.getOutcome(), event.getRuleVersion(),
                    event.getOccurredAt(), event.getCorrelationId(), event.getEntryHash());
        }
    }

    public record IntegrityResponse(boolean intact, long firstInvalidSequence, String status) {
    }
}