package et.nlt.ngelp.modules.reporting;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.api.AckResponse;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.claims.domain.ClaimStatus;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.persistence.criteria.Predicate;

/**
 * Institution-scoped dashboards and portfolio reporting (SRS 4.14, WP-041).
 *
 * <p>Every aggregate is computed over the same institution-scoped record set used by the list
 * endpoints, so a cross-tenant total can never leak through a metric.
 */
@RestController
@RequestMapping("/api/v1/reports")
@Tag(name = "Reporting", description = "Institution-scoped dashboards and portfolio reporting")
public class ReportingController {

    private final ReportingService reportingService;

    public ReportingController(ReportingService reportingService) {
        this.reportingService = reportingService;
    }

    @GetMapping("/dashboard")
    @Operation(summary = "Institution-scoped operational dashboard")
    public ResponseEntity<DashboardResponse> dashboard() {
        return ResponseEntity.ok(reportingService.dashboard(currentActor()));
    }

    @GetMapping("/portfolio")
    @Operation(summary = "Guarantee portfolio by status and type")
    public ResponseEntity<PortfolioResponse> portfolio(
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(
                    iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(
                    iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(reportingService.portfolio(currentActor(), from, to));
    }

    @GetMapping("/applications")
    @Operation(summary = "Application pipeline by status")
    public ResponseEntity<Map<String, Long>> applicationPipeline() {
        return ResponseEntity.ok(reportingService.applicationPipeline(currentActor()));
    }

    @GetMapping("/claims")
    @Operation(summary = "Claims by status")
    public ResponseEntity<Map<String, Long>> claimPipeline() {
        return ResponseEntity.ok(reportingService.claimPipeline(currentActor()));
    }

    @GetMapping("/guarantees/export.csv")
    @Operation(summary = "Authorized CSV export of the guarantee portfolio")
    public ResponseEntity<String> exportCsv(@RequestHeader(value = "X-Export-Reason", required = false) String reason) {
        return ResponseEntity.ok()
                .header("Content-Type", "text/csv; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=ngelp-guarantees.csv")
                .body(reportingService.exportGuaranteesCsv(currentActor(), reason));
    }

    @GetMapping("/expiring")
    @Operation(summary = "Guarantees approaching expiry within the configured alert window")
    public ResponseEntity<List<ExpiringGuarantee>> expiring(@RequestParam(defaultValue = "30") int withinDays) {
        return ResponseEntity.ok(reportingService.expiring(currentActor(), withinDays));
    }

    private static AuthenticatedActor currentActor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return et.nlt.ngelp.common.security.ActorResolver.from(authentication);
    }

    public record DashboardResponse(UUID institutionId, String institutionName, Instant asOf,
            long applicationCount, long openApplicationCount, long guaranteeCount, long activeGuaranteeCount,
            long expiringGuaranteeCount, long claimCount, long openClaimCount, long disputeCount,
            long openDisputeCount, BigDecimal issuedFaceValue, BigDecimal outstandingValue,
            BigDecimal claimsValue) {
    }

    public record PortfolioResponse(UUID institutionId, Instant asOf, long totalGuarantees,
            Map<String, Long> byStatus, Map<String, Long> byType, BigDecimal issuedFaceValue,
            BigDecimal outstandingValue) {
    }

    public record ExpiringGuarantee(UUID id, String reference, String applicantName, String beneficiaryName,
            LocalDate expiryDate, long daysToExpiry, BigDecimal outstandingAmount, String currency,
            GuaranteeStatus status) {
    }
}