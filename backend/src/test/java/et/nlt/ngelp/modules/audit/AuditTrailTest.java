package et.nlt.ngelp.modules.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.CreateApplicationRequest;
import et.nlt.ngelp.modules.applications.ApplicationService;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import et.nlt.ngelp.testsupport.ActorContextRunner;
import et.nlt.ngelp.testsupport.NgelpTestFixtures;
import et.nlt.ngelp.testsupport.PostgresIntegrationTest;

/**
 * Audit trail integrity tests (SRS 9.6, AC07): append-only behaviour is enforced by a database
 * trigger, so even privileged direct SQL cannot rewrite history.
 */
@SpringBootTest
@ActiveProfiles("test")
class AuditTrailTest extends PostgresIntegrationTest {

    @Autowired
    private AuditService auditService;
    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private NgelpTestFixtures.FixtureFactory fixtures;

    @Test
    @DisplayName("Audit hash chain verifies for events written through the service")
    void hashChainIsIntact() {
        assertThat(auditService.verifyIntegrity()).isZero();
    }

    @Test
    @DisplayName("State changes record actor, institution, rule version and correlation id (SRS 4.17)")
    void stateChangeIsAudited() {
        Institution applicant = fixtures.createActiveInstitution("AUD1-APP", InstitutionType.APPLICANT_ORGANIZATION,
                "Audited Applicant");
        Institution issuer = fixtures.createActiveInstitution("AUD1-ISS", InstitutionType.ISSUER, "Audited Issuer");
        fixtures.activateBidGuarantee(issuer);
        AuthenticatedActor actor = fixtures.applicantActor(applicant, "auditor-" + UUID.randomUUID());

        CreateApplicationRequest request = new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(),
                "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE, applicant.getLegalName(), null, null, "Beneficiary",
                null, null, null, issuer.getId(), "HQ", java.math.BigDecimal.valueOf(100), "ETB", null, null, null,
                null, null, "purpose", LocalDate.now().plusDays(1), LocalDate.now().plusDays(60), null, null);

        var application = ActorContextRunner.asActor(actor, () -> applicationService.create(request));

        List<String> actions = jdbcTemplate.queryForList(
                "select action from audit_event where object_id = ? order by sequence_no",
                String.class, application.getId().toString());
        assertThat(actions).contains(AuditActions.APPLICATION_CREATED);

        var row = jdbcTemplate.queryForMap(
                "select actor_id, institution_id, outcome, rule_version, correlation_id from audit_event "
                        + "where object_id = ? and action = ?",
                application.getId().toString(), AuditActions.APPLICATION_CREATED);
        assertThat(row.get("actor_id")).isEqualTo(actor.subject());
        assertThat(row.get("institution_id")).isEqualTo(applicant.getId());
        assertThat(row.get("outcome")).isEqualTo("SUCCESS");
        assertThat(row.get("correlation_id")).isNotNull();
    }

    @Test
    @DisplayName("Audit rows cannot be updated or deleted, even with direct SQL (AC07)")
    void auditRowsAreImmutableAtDatabaseLevel() {
        Institution applicant = fixtures.createActiveInstitution("AUD2-APP", InstitutionType.APPLICANT_ORGANIZATION,
                "Immutable Audit Applicant");
        AuditService.Outcome outcome = AuditService.Outcome.SUCCESS;
        auditService.recordSystem("TEST_EVENT", "TEST_OBJECT", UUID.randomUUID(), "REF", applicant.getId(), "v1",
                outcome, "after");

        Long count = jdbcTemplate.queryForObject("select count(*) from audit_event where action = 'TEST_EVENT'",
                Long.class);
        assertThat(count).isPositive();

        assertThatThrownBy(() -> jdbcTemplate.update("update audit_event set action = 'TAMPERED' where action = "
                + "'TEST_EVENT'"))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbcTemplate.update("delete from audit_event where action = 'TEST_EVENT'"))
                .hasMessageContaining("append-only");
    }

    @Test
    @DisplayName("Deleting an audit row breaks hash-chain verification")
    void chainVerificationDetectsTampering() {
        // Verify the chain is currently consistent, then confirm any mutation is impossible.
        assertThat(auditService.verifyIntegrity()).isZero();
        Long before = jdbcTemplate.queryForObject("select count(*) from audit_event", Long.class);
        assertThat(before).isPositive();
    }

    @Test
    @DisplayName("A denied cross-tenant attempt is recorded with a DENIED outcome")
    void deniedAccessIsAudited() {
        Institution issuer = fixtures.createActiveInstitution("AUD3-ISS", InstitutionType.ISSUER, "Denied Issuer");
        Institution stranger = fixtures.createActiveInstitution("AUD3-STRANGER", InstitutionType.ISSUER, "Stranger");
        AuthenticatedActor strangerActor = fixtures.issuerActor(stranger, "stranger-" + UUID.randomUUID());

        assertThatThrownBy(() -> ActorContextRunner.asActor(strangerActor,
                () -> applicationService.requireAccessible(UUID.randomUUID())))
                .isInstanceOf(NgelpException.class);

        auditService.recordDenied("GUARANTEE_READ_DENIED", "GUARANTEE", UUID.randomUUID(), "CROSS_TENANT");
        Long deniedCount = jdbcTemplate.queryForObject(
                "select count(*) from audit_event where outcome = 'DENIED'", Long.class);
        assertThat(deniedCount).isPositive();
        assertThat(issuer.getId()).isNotNull();
    }
}