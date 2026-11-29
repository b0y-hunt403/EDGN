package et.nlt.ngelp.modules.applications;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.CreateApplicationRequest;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.UpdateApplicationRequest;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.ApplicationTransitions;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.integrations.IdempotencyService;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import et.nlt.ngelp.testsupport.ActorContextRunner;
import et.nlt.ngelp.testsupport.NgelpTestFixtures;
import et.nlt.ngelp.testsupport.PostgresIntegrationTest;

/** Application submission, validation and issuer-authority tests (SRS 4.4, 4.5, 10.3). */
@SpringBootTest
@ActiveProfiles("test")
class ApplicationServiceTest extends PostgresIntegrationTest {

    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private IdempotencyService idempotencyService;
    @Autowired
    private NgelpTestFixtures.FixtureFactory fixtures;

    private record World(Institution applicant, Institution issuer, AuthenticatedActor applicantActor,
            AuthenticatedActor issuerActor) {
    }

    private World newWorld(String tag) {
        Institution applicant = fixtures.createActiveInstitution(tag + "-APP", InstitutionType.APPLICANT_ORGANIZATION,
                "Applicant " + tag);
        Institution issuer = fixtures.createActiveInstitution(tag + "-ISS", InstitutionType.ISSUER, "Issuer " + tag);
        fixtures.activateBidGuarantee(issuer);
        return new World(applicant, issuer, fixtures.applicantActor(applicant, "applicant-" + tag),
                fixtures.issuerActor(issuer, "issuer-" + tag));
    }

    private CreateApplicationRequest request(World world, String externalReference) {
        return new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(), "BID-GUARANTEE",
                GuaranteeType.BID_GUARANTEE, world.applicant().getLegalName(),
                world.applicant().getRegistrationNumber(), null, "Procuring Entity", "REG-BEN", null, null,
                world.issuer().getId(), "HQ", BigDecimal.valueOf(750_000), "ETB", "TENDER-1", "Works",
                BigDecimal.valueOf(1_500_000), null, null, "bid security", LocalDate.now().plusDays(5),
                LocalDate.now().plusDays(120), externalReference, null);
    }

    @Test
    @DisplayName("Draft creation and submission record issuer acknowledgement separately from approval")
    void createAndSubmit() {
        World world = newWorld("APP1");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP1")));
        assertThat(draft.getStatus()).isEqualTo(ApplicationStatus.DRAFT);

        GuaranteeApplication submitted = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.submit(draft.getId()));
        assertThat(submitted.getStatus()).isEqualTo(ApplicationStatus.SUBMITTED);
        assertThat(submitted.getSubmittedAt()).isNotNull();
        assertThat(submitted.getIssuerAcknowledgedAt()).isNotNull();
        assertThat(submitted.getDecidedAt()).isNull();
        assertThat(submitted.getValidationOutcome()).contains("\"valid\":true");
    }

    @Test
    @DisplayName("Submitting an application with an expiry date before the effective date fails validation")
    void invalidDatesFailValidation() {
        World world = newWorld("APP2");
        CreateApplicationRequest invalid = new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(),
                "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE, world.applicant().getLegalName(), null, null,
                "Beneficiary", null, null, null, world.issuer().getId(), "HQ", BigDecimal.valueOf(100), "ETB", null,
                null, null, null, null, "purpose", LocalDate.now().plusDays(30), LocalDate.now().plusDays(10),
                null, null);
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(invalid));

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.submit(draft.getId())))
                .isInstanceOf(NgelpException.class)
                .satisfies(e -> assertThat(e.getMessage()).contains("expiry date must be after"));
    }

    @Test
    @DisplayName("A duplicate external reference for the same issuer is rejected (SRS 4.4)")
    void duplicateExternalReferenceIsRejected() {
        World world = newWorld("APP3");
        ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-DUP")));
        GuaranteeApplication second = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-DUP")));
        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.submit(second.getId()));

        GuaranteeApplication third = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-DUP")));
        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.submit(third.getId())))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.DUPLICATE_REFERENCE);
    }

    @Test
    @DisplayName("An issuer that is not activated for the product cannot receive an application")
    void unactivatedIssuerIsRejected() {
        World world = newWorld("APP4");
        Institution inactiveIssuer = fixtures.createActiveInstitution("APP4-ISS2", InstitutionType.ISSUER,
                "Not Activated Bank");
        CreateApplicationRequest request = new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(),
                "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE, world.applicant().getLegalName(), null, null,
                "Beneficiary", null, null, null, inactiveIssuer.getId(), "HQ", BigDecimal.valueOf(100), "ETB",
                null, null, null, null, null, "purpose", LocalDate.now().plusDays(1),
                LocalDate.now().plusDays(60), null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("An application cannot be routed to the applicant's own institution")
    void selfRoutingIsRejected() {
        World world = newWorld("APP5");
        CreateApplicationRequest request = new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(),
                "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE, world.applicant().getLegalName(), null, null,
                "Beneficiary", null, null, null, world.applicant().getId(), "HQ", BigDecimal.valueOf(100), "ETB",
                null, null, null, null, null, "purpose", LocalDate.now().plusDays(1),
                LocalDate.now().plusDays(60), null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request)))
                .isInstanceOf(NgelpException.class);
    }

    @Test
    @DisplayName("Only the responsible issuer can review; the applicant is denied (SRS 4.5)")
    void onlyResponsibleIssuerCanReview() {
        World world = newWorld("APP6");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP6")));
        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.submit(draft.getId()));

        // The applicant lacks the issuer review permission and the issuer identity, so review is denied.
        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.startReview(draft.getId())))
                .isInstanceOf(NgelpException.class);

        // A different institution that does hold the permission is still refused by issuer authority.
        Institution otherBank = fixtures.createActiveInstitution("APP6-OTHER", InstitutionType.ISSUER,
                "Unrelated Bank");
        assertThatThrownBy(() -> ActorContextRunner.asActor(fixtures.issuerActor(otherBank, "intruder"),
                () -> applicationService.startReview(draft.getId())))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.ISSUER_AUTHORITY_REQUIRED);

        var result = ActorContextRunner.asActor(world.issuerActor(), () -> applicationService.startReview(draft.getId()));
        assertThat(result.application().getStatus()).isEqualTo(ApplicationStatus.UNDER_REVIEW);
        assertThat(result.approvalTaskId()).isNotNull();
    }

    @Test
    @DisplayName("A foreign institution cannot read an application")
    void crossTenantApplicationReadIsDenied() {
        World world = newWorld("APP7");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP7")));

        Institution stranger = fixtures.createActiveInstitution("APP7-STRANGER", InstitutionType.ISSUER,
                "Unrelated Bank");
        assertThatThrownBy(() -> ActorContextRunner.asActor(fixtures.issuerActor(stranger, "stranger"),
                () -> applicationService.requireAccessible(draft.getId())))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.CROSS_TENANT_ACCESS_DENIED);
    }

    @Test
    @DisplayName("Invalid state transitions are rejected (SRS 4.17)")
    void invalidTransitionsAreRejected() {
        assertThat(ApplicationTransitions.isAllowed(ApplicationStatus.SUBMITTED, ApplicationStatus.ISSUED)).isFalse();
        assertThat(ApplicationTransitions.isAllowed(ApplicationStatus.REJECTED, ApplicationStatus.APPROVED)).isFalse();
        assertThat(ApplicationTransitions.isAllowed(ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW))
                .isTrue();
        assertThat(ApplicationTransitions.isTerminal(ApplicationStatus.REJECTED)).isTrue();

        World world = newWorld("APP8");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP8")));
        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.submit(draft.getId()));
        ActorContextRunner.asActor(world.issuerActor(), () -> applicationService.startReview(draft.getId()));

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.issuerActor(),
                () -> applicationService.decide(draft.getId(), ApplicationStatus.ISSUED, "skip", null)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_STATE_TRANSITION);
    }

    @Test
    @DisplayName("A submitted application cannot be edited by the applicant")
    void submittedApplicationIsLocked() {
        World world = newWorld("APP9");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP9")));
        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.submit(draft.getId()));

        UpdateApplicationRequest update = new UpdateApplicationRequest("New applicant", "New beneficiary", null,
                null, world.issuer().getId(), "HQ", BigDecimal.valueOf(1000), "ETB", "C", "T", null, null, null,
                "purpose", LocalDate.now().plusDays(1), LocalDate.now().plusDays(60), "HIGH");
        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.update(draft.getId(), update)))
                .isInstanceOf(NgelpException.class);
    }

    @Test
    @DisplayName("An information request moves the application out of review and back again")
    void informationRequestCycle() {
        World world = newWorld("APP10");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP10")));
        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.submit(draft.getId()));
        ActorContextRunner.asActor(world.issuerActor(), () -> applicationService.startReview(draft.getId()));

        ActorContextRunner.asActor(world.issuerActor(), () -> applicationService.requestInformation(draft.getId(),
                new et.nlt.ngelp.modules.applications.api.ApplicationApi.InformationRequestRequest(
                        "Missing tax certificate", "Please upload the 2026 tax certificate", LocalDate.now().plusDays(7),
                        "idem-1")));
        assertThat(ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.requireAccessible(draft.getId())).getStatus())
                .isEqualTo(ApplicationStatus.INFORMATION_REQUESTED);

        ActorContextRunner.asActor(world.applicantActor(), () -> applicationService.respondToInformationRequest(
                draft.getId(), new et.nlt.ngelp.modules.applications.api.ApplicationApi
                        .InformationResponseRequest("Certificate attached", "idem-2")));
        assertThat(ActorContextRunner.asActor(world.issuerActor(),
                () -> applicationService.requireAccessible(draft.getId())).getStatus())
                .isEqualTo(ApplicationStatus.UNDER_REVIEW);
    }

    @Test
    @DisplayName("Idempotent submission replays the stored result instead of duplicating (SRS 11.6, AC10)")
    void idempotentSubmissionReplays() {
        World world = newWorld("APP11");
        GuaranteeApplication draft = ActorContextRunner.asActor(world.applicantActor(),
                () -> applicationService.create(request(world, "EXT-APP11")));

        String key = "idem-" + UUID.randomUUID();
        AuthenticatedActor actor = world.applicantActor();

        var first = ActorContextRunner.asActor(actor, () -> idempotencyService.execute(actor.institutionId(),
                "APPLICATION_SUBMIT", key, draft.getId().toString(), String.class,
                () -> "submitted:" + draft.getId()));
        var second = ActorContextRunner.asActor(actor, () -> idempotencyService.execute(actor.institutionId(),
                "APPLICATION_SUBMIT", key, draft.getId().toString(), String.class,
                () -> "submitted-again:" + draft.getId()));

        assertThat(first.replayed()).isFalse();
        assertThat(second.replayed()).isTrue();
        assertThat(second.body()).isEqualTo(first.body());
    }

    @Test
    @DisplayName("Reusing an idempotency key with a different payload is rejected")
    void idempotencyConflictIsRejected() {
        World world = newWorld("APP12");
        AuthenticatedActor actor = world.applicantActor();
        String key = "idem-" + UUID.randomUUID();

        ActorContextRunner.asActor(actor, () -> idempotencyService.<String>execute(actor.institutionId(), "TEST_OP", key,
                "payload-a", String.class, () -> "ok"));

        assertThatThrownBy(() -> ActorContextRunner.asActor(actor,
                () -> idempotencyService.<String>execute(actor.institutionId(), "TEST_OP", key, "payload-b", String.class,
                        () -> "ok")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD);
    }

    @Test
    @DisplayName("Mutating commands require an Idempotency-Key")
    void missingIdempotencyKeyIsRejected() {
        World world = newWorld("APP13");
        AuthenticatedActor actor = world.applicantActor();
        assertThatThrownBy(() -> ActorContextRunner.asActor(actor,
                () -> idempotencyService.<String>execute(actor.institutionId(), "TEST_OP", "  ", "p", String.class,
                        () -> "ok")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
    }
}