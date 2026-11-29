package et.nlt.ngelp.modules.reporting;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.claims.domain.Claim;
import et.nlt.ngelp.modules.claims.domain.ClaimRepository;
import et.nlt.ngelp.modules.claims.domain.ClaimStatus;
import et.nlt.ngelp.modules.disputes.domain.DisputeCase;
import et.nlt.ngelp.modules.disputes.domain.DisputeCaseRepository;
import et.nlt.ngelp.modules.disputes.domain.DisputeStatus;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.registry.domain.GuaranteeTransitions;
import et.nlt.ngelp.modules.reporting.ReportingController.DashboardResponse;
import et.nlt.ngelp.modules.reporting.ReportingController.ExpiringGuarantee;
import et.nlt.ngelp.modules.reporting.ReportingController.PortfolioResponse;
import jakarta.persistence.criteria.Predicate;

/** Institution-scoped analytics computed on the same authorized record set as the list APIs. */
@Service
public class ReportingService {

    private final GuaranteeRepositoryHolder guarantees;
    private final GuaranteeApplicationRepository applications;
    private final ClaimRepository claims;
    private final DisputeCaseRepository disputes;
    private final InstitutionRepository institutions;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;

    public ReportingService(GuaranteeRepositoryHolder guarantees, GuaranteeApplicationRepository applications,
            ClaimRepository claims, DisputeCaseRepository disputes, InstitutionRepository institutions,
            AuthorizationService authorizationService, AuditService auditService) {
        this.guarantees = guarantees;
        this.applications = applications;
        this.claims = claims;
        this.disputes = disputes;
        this.institutions = institutions;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public DashboardResponse dashboard(AuthenticatedActor actor) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_READ, actor);
        UUID scope = requireScope(actor);
        List<Guarantee> guaranteeList = scopedGuarantees(actor);
        List<GuaranteeApplication> applicationList = scopedApplications(actor);
        List<Claim> claimList = scopedClaims(actor);
        List<DisputeCase> disputeList = scopedDisputes(actor);

        long active = guaranteeList.stream().filter(g -> !GuaranteeTransitions.isExpired(g.getStatus())).count();
        long expiring = guaranteeList.stream()
                .filter(g -> !GuaranteeTransitions.isExpired(g.getStatus())
                        && ChronoUnit.DAYS.between(LocalDate.now(), g.getExpiryDate()) <= 30
                        && !g.getExpiryDate().isBefore(LocalDate.now()))
                .count();
        BigDecimal issued = sumGuarantees(guaranteeList, g -> g.getAmount());
        BigDecimal outstanding = sumGuarantees(guaranteeList, g -> g.getOutstandingAmount());

        long openApplications = applicationList.stream().filter(a -> isOpen(a.getStatus())).count();
        long openClaims = claimList.stream()
                .filter(c -> c.getStatus() != ClaimStatus.SETTLED && c.getStatus() != ClaimStatus.REJECTED
                        && c.getStatus() != ClaimStatus.WITHDRAWN)
                .count();
        long openDisputes = disputeList.stream().filter(d -> d.getStatus() != DisputeStatus.CLOSED).count();

        return new DashboardResponse(scope, institutionName(scope), Instant.now(), (long) applicationList.size(),
                openApplications, (long) guaranteeList.size(), active, expiring, (long) claimList.size(),
                openClaims, (long) disputeList.size(), openDisputes, issued, outstanding,
                sumClaims(claimList, Claim::getAmount));
    }

    @Transactional(readOnly = true)
    public PortfolioResponse portfolio(AuthenticatedActor actor, LocalDate from, LocalDate to) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_READ, actor);
        UUID scope = requireScope(actor);
        List<Guarantee> guaranteeList = scopedGuarantees(actor).stream()
                .filter(g -> from == null || !g.getIssueDate().isBefore(from))
                .filter(g -> to == null || !g.getIssueDate().isAfter(to))
                .toList();

        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (GuaranteeStatus status : GuaranteeStatus.values()) {
            long count = guaranteeList.stream().filter(g -> g.getStatus() == status).count();
            if (count > 0) {
                byStatus.put(status.name(), count);
            }
        }
        Map<String, Long> byType = new LinkedHashMap<>();
        guaranteeList.stream().collect(java.util.stream.Collectors.groupingBy(
                g -> g.getGuaranteeType().getDisplayName(), java.util.stream.Collectors.counting()))
                .forEach((type, count) -> byType.put(type, count));

        return new PortfolioResponse(scope, Instant.now(), guaranteeList.size(), byStatus, byType,
                sumGuarantees(guaranteeList, g -> g.getAmount()), sumGuarantees(guaranteeList, g -> g.getOutstandingAmount()));
    }

    @Transactional(readOnly = true)
    public Map<String, Long> applicationPipeline(AuthenticatedActor actor) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_READ, actor);
        requireScope(actor);
        Map<String, Long> counts = new LinkedHashMap<>();
        for (ApplicationStatus status : ApplicationStatus.values()) {
            long count = scopedApplications(actor).stream().filter(a -> a.getStatus() == status).count();
            if (count > 0) {
                counts.put(status.name(), count);
            }
        }
        return counts;
    }

    @Transactional(readOnly = true)
    public Map<String, Long> claimPipeline(AuthenticatedActor actor) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_READ, actor);
        requireScope(actor);
        Map<String, Long> counts = new LinkedHashMap<>();
        for (ClaimStatus status : ClaimStatus.values()) {
            long count = scopedClaims(actor).stream().filter(c -> c.getStatus() == status).count();
            if (count > 0) {
                counts.put(status.name(), count);
            }
        }
        return counts;
    }

    @Transactional(readOnly = true)
    public List<ExpiringGuarantee> expiring(AuthenticatedActor actor, int withinDays) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_READ, actor);
        requireScope(actor);
        LocalDate limit = LocalDate.now().plusDays(withinDays);
        return scopedGuarantees(actor).stream()
                .filter(g -> !GuaranteeTransitions.isExpired(g.getStatus()))
                .filter(g -> !g.getExpiryDate().isAfter(limit))
                .sorted(java.util.Comparator.comparing(Guarantee::getExpiryDate))
                .map(g -> new ExpiringGuarantee(g.getId(), g.getReference(), g.getApplicantName(),
                        g.getBeneficiaryName(), g.getExpiryDate(),
                        ChronoUnit.DAYS.between(LocalDate.now(), g.getExpiryDate()), g.getOutstandingAmount(),
                        g.getCurrency(), g.getStatus()))
                .toList();
    }

    /** Authorized CSV export. Requires the explicit export permission and is itself audited. */
    @Transactional(readOnly = true)
    public String exportGuaranteesCsv(AuthenticatedActor actor, String reason) {
        authorizationService.assertPermission(AuthenticatedActor.Permissions.REPORT_EXPORT, actor);
        UUID scope = requireScope(actor);
        StringBuilder csv = new StringBuilder(
                "reference,verificationCode,issuer,applicant,beneficiary,guaranteeType,amount,currency,issueDate,expiryDate,status,registryState\n");
        for (Guarantee guarantee : scopedGuarantees(actor)) {
            csv.append(escape(guarantee.getReference())).append(',')
                    .append(escape(guarantee.getVerificationCode())).append(',')
                    .append(escape(institutionName(guarantee.getInstitutionId()))).append(',')
                    .append(escape(guarantee.getApplicantName())).append(',')
                    .append(escape(guarantee.getBeneficiaryName())).append(',')
                    .append(escape(guarantee.getGuaranteeType().getDisplayName())).append(',')
                    .append(guarantee.isPublicAmountVisible() ? guarantee.getAmount().toPlainString() : "")
                    .append(',').append(guarantee.getCurrency()).append(',').append(guarantee.getIssueDate())
                    .append(',').append(guarantee.getExpiryDate()).append(',').append(guarantee.getStatus())
                    .append(',').append(guarantee.getRegistryState()).append('\n');
        }
        auditService.record(AuditActions.REPORT_EXPORTED, "GUARANTEE", null, "portfolio-csv", scope, reason,
                Outcome.SUCCESS);
        return csv.toString();
    }

    // ---------------------------------------------------------------- scope helpers

    private UUID requireScope(AuthenticatedActor actor) {
        if (actor.institutionId() == null && !authorizationService.hasCrossTenantMandate(actor)) {
            throw new et.nlt.ngelp.common.error.NgelpException(
                    et.nlt.ngelp.common.error.ErrorCode.CROSS_TENANT_ACCESS_DENIED,
                    "Reporting requires an institution-scoped identity");
        }
        return actor.institutionId();
    }

    private List<Guarantee> scopedGuarantees(AuthenticatedActor actor) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && authorizationService.hasCrossTenantMandate(actor);
        var spec = (org.springframework.data.jpa.domain.Specification<Guarantee>) (root, query, cb) -> {
            if (crossTenant) {
                return cb.conjunction();
            }
            List<Predicate> predicates = new java.util.ArrayList<>();
            predicates.add(cb.or(
                    cb.equal(root.get("institutionId"), scope),
                    cb.equal(root.get("applicantInstitutionId"), scope),
                    cb.equal(root.get("beneficiaryInstitutionId"), scope)));
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        return guarantees.repository().findAll(spec);
    }

    private List<GuaranteeApplication> scopedApplications(AuthenticatedActor actor) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && authorizationService.hasCrossTenantMandate(actor);
        var spec = (org.springframework.data.jpa.domain.Specification<GuaranteeApplication>) (root, query, cb) -> {
            if (crossTenant) {
                return cb.conjunction();
            }
            return cb.or(
                    cb.equal(root.get("institutionId"), scope),
                    cb.equal(root.get("issuerInstitutionId"), scope),
                    cb.equal(root.get("beneficiaryInstitutionId"), scope));
        };
        return applications.findAll(spec);
    }

    private List<Claim> scopedClaims(AuthenticatedActor actor) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && authorizationService.hasCrossTenantMandate(actor);
        var spec = (org.springframework.data.jpa.domain.Specification<Claim>) (root, query, cb) -> crossTenant
                ? cb.conjunction()
                : cb.or(cb.equal(root.get("institutionId"), scope), cb.equal(root.get("issuerInstitutionId"), scope));
        return claims.findAll(spec);
    }

    private List<DisputeCase> scopedDisputes(AuthenticatedActor actor) {
        UUID scope = actor.institutionId();
        boolean crossTenant = scope == null && authorizationService.hasCrossTenantMandate(actor);
        var spec = (org.springframework.data.jpa.domain.Specification<DisputeCase>) (root, query, cb) -> crossTenant
                ? cb.conjunction()
                : cb.or(cb.equal(root.get("institutionId"), scope),
                        cb.equal(root.get("counterpartyInstitutionId"), scope));
        return disputes.findAll(spec);
    }

    private static boolean isOpen(ApplicationStatus status) {
        return status != ApplicationStatus.REJECTED && status != ApplicationStatus.WITHDRAWN
                && status != ApplicationStatus.CLOSED && status != ApplicationStatus.ISSUED;
    }

    private static BigDecimal sumGuarantees(List<Guarantee> values, java.util.function.Function<Guarantee, BigDecimal> f) {
        return values.stream().map(f).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal sumClaims(List<Claim> values, java.util.function.Function<Claim, BigDecimal> f) {
        return values.stream().map(f).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private String institutionName(UUID id) {
        return id == null ? "All institutions" : institutions.findById(id).map(Institution::getLegalName).orElse(null);
    }

    private static String escape(String value) {
        if (value == null) {
            return "";
        }
        String quoted = value.replace("\"", "\"\"");
        return quoted.contains(",") || quoted.contains("\"") || quoted.contains("\n") ? "\"" + quoted + "\""
                : quoted;
    }

    /** Thin wrapper so reporting depends on the registry repository type, not the registry service. */
    @org.springframework.stereotype.Component
    public static class GuaranteeRepositoryHolder {

        private final et.nlt.ngelp.modules.registry.domain.GuaranteeRepository repository;

        public GuaranteeRepositoryHolder(et.nlt.ngelp.modules.registry.domain.GuaranteeRepository repository) {
            this.repository = repository;
        }

        public et.nlt.ngelp.modules.registry.domain.GuaranteeRepository repository() {
            return repository;
        }
    }
}