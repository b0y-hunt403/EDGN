package et.nlt.ngelp.modules.registry;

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
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.applications.ApplicationService;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import et.nlt.ngelp.modules.registry.api.RegistryApi.AmendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ExtendGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.IssueGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.ReleaseRequestCommand;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.testsupport.ActorContextRunner;
import et.nlt.ngelp.testsupport.NgelpTestFixtures;
import et.nlt.ngelp.testsupport.PostgresIntegrationTest;

/**
 * Registry lifecycle, issuer-authority and cross-tenant isolation tests (SRS 4.6, 4.8, 4.10, 9.3).
 */
@SpringBootTest
@ActiveProfiles("test")
class GuaranteeRegistryServiceTest extends PostgresIntegrationTest {

    @Autowired
    private GuaranteeRegistryService registryService;
    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private GuaranteeApplicationRepository applicationRepository;
    @Autowired
    private NgelpTestFixtures.FixtureFactory fixtures;

    private record World(Institution applicant, Institution issuer, Institution beneficiary, String applicantRef,
            AuthenticatedActor applicantActor, AuthenticatedActor issuerActor,
            AuthenticatedActor beneficiaryActor) {
    }

    private World newWorld(String tag) {
        Institution applicant = fixtures.createActiveInstitution(tag + "-APP", InstitutionType.APPLICANT_ORGANIZATION,
                "Applicant " + tag);
        Institution issuer = fixtures.createActiveInstitution(tag + "-ISS", InstitutionType.ISSUER, "Issuer " + tag);
        Institution beneficiary = fixtures.createActiveInstitution(tag + "-BEN", InstitutionType.BENEFICIARY,
                "Beneficiary " + tag);
        GuaranteeProductVersion version = fixtures.activateBidGuarantee(issuer);

        AuthenticatedActor applicantActor = fixtures.applicantActor(applicant, "applicant-" + tag);
        CreateApplicationRequest request = new CreateApplicationRequest(
                fixtures.bidGuaranteeProduct().getId(), "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE,
                applicant.getLegalName(), applicant.getRegistrationNumber(), beneficiary.getId(),
                beneficiary.getLegalName(), beneficiary.getRegistrationNumber(), "buyer contact",
                "buyer@example.test", issuer.getId(), "MAIN", BigDecimal.valueOf(1_500_000), "ETB",
                "TENDER-2027-001", "Bridge rehabilitation", BigDecimal.valueOf(3_000_000), "TENDER-2027-001",
                null, "procurement purpose", LocalDate.now().plusDays(7), LocalDate.now().plusDays(180),
                "EXT-" + tag, null);

        GuaranteeApplication application = ActorContextRunner.asActor(applicantActor,
                () -> applicationService.create(request));
        ActorContextRunner.asActor(applicantActor, () -> applicationService.submit(application.getId()));
        return new World(applicant, issuer, beneficiary, application.getReference(), applicantActor,
                fixtures.issuerActor(issuer, "issuer-" + tag),
                fixtures.beneficiaryActor(beneficiary, "beneficiary-" + tag));
    }

    private Guarantee issueGuarantee(World world) {
        GuaranteeApplication application = applicationRepository.findByReference(world.applicantRef()).orElseThrow();
        application.setStatus(ApplicationStatus.APPROVED);
        application.setIssuerDecisionReference("DEC-" + UUID.randomUUID());
        applicationRepository.save(application);

        IssueGuaranteeRequest request = new IssueGuaranteeRequest(application.getId(),
                "ISS-" + UUID.randomUUID().toString().substring(0, 8), "CONF-" + UUID.randomUUID(),
                BigDecimal.valueOf(1_500_000), "ETB", LocalDate.now(), LocalDate.now().plusDays(1),
                LocalDate.now().plusDays(180), null, "VALIDATED", null);
        return ActorContextRunner.asActor(world.issuerActor(), () -> registryService.issue(request));
    }

    @Test
    @DisplayName("Issuer-confirmed issuance creates a unique registry reference and first immutable version")
    void issueRegistersGuarantee() {
        World world = newWorld("ISSUE1");
        Guarantee guarantee = issueGuarantee(world);

        assertThat(guarantee.getReference()).startsWith("NGE-GT-");
        assertThat(guarantee.getVerificationCode()).hasSize(16);
        assertThat(guarantee.getStatus()).isEqualTo(GuaranteeStatus.ISSUED);
        assertThat(guarantee.getOutstandingAmount()).isEqualByComparingTo("1500000");
        assertThat(registryService.versions(guarantee.getId())).hasSize(1);
        assertThat(registryService.versions(guarantee.getId()).get(0).isCurrent()).isTrue();

        GuaranteeApplication application = applicationRepository.findById(guarantee.getApplicationId()).orElseThrow();
        assertThat(application.getStatus()).isEqualTo(ApplicationStatus.ISSUED);
    }

    @Test
    @DisplayName("Only the responsible issuer may confirm issuance (SRS 4.5, AC05)")
    void otherIssuerCannotConfirmIssuance() {
        World world = newWorld("ISSUE2");
        Institution otherBank = fixtures.createActiveInstitution("ISSUE2-OTHER", InstitutionType.ISSUER,
                "Other Bank");
        GuaranteeApplication application = applicationRepository.findByReference(world.applicantRef()).orElseThrow();
        application.setStatus(ApplicationStatus.APPROVED);
        applicationRepository.save(application);

        IssueGuaranteeRequest request = new IssueGuaranteeRequest(application.getId(), "ISS-OTHER", "CONF-OTHER",
                BigDecimal.valueOf(1_500_000), "ETB", LocalDate.now(), LocalDate.now().plusDays(1),
                LocalDate.now().plusDays(180), null, null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(fixtures.issuerActor(otherBank, "intruder"),
                () -> registryService.issue(request)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.ISSUER_AUTHORITY_REQUIRED);
    }

    @Test
    @DisplayName("Issuance is rejected before issuer approval is recorded")
    void issuanceRequiresApproval() {
        World world = newWorld("ISSUE3");
        GuaranteeApplication application = applicationRepository.findByReference(world.applicantRef()).orElseThrow();
        IssueGuaranteeRequest request = new IssueGuaranteeRequest(application.getId(), "ISS-PREMATURE",
                "CONF-PREMATURE", BigDecimal.valueOf(1_500_000), "ETB", LocalDate.now(),
                LocalDate.now().plusDays(1), LocalDate.now().plusDays(180), null, null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.issuerActor(), () -> registryService.issue(request)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_STATE_TRANSITION);
    }

    @Test
    @DisplayName("An applicant cannot read a guarantee it is not a party to (AC02)")
    void crossTenantGuaranteeReadIsDenied() {
        World world = newWorld("TENANT1");
        Guarantee guarantee = issueGuarantee(world);

        Institution stranger = fixtures.createActiveInstitution("TENANT1-STRANGER", InstitutionType.ISSUER,
                "Unrelated Bank");
        AuthenticatedActor strangerActor = fixtures.issuerActor(stranger, "stranger");

        assertThatThrownBy(() -> ActorContextRunner.asActor(strangerActor,
                () -> registryService.requireAccessible(guarantee.getId(),
                        AuthenticatedActor.Permissions.GUARANTEE_READ)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.CROSS_TENANT_ACCESS_DENIED);
    }

    @Test
    @DisplayName("Issuer, applicant and beneficiary may each read the guarantee")
    void partiesCanReadTheirGuarantee() {
        World world = newWorld("PARTIES");
        Guarantee guarantee = issueGuarantee(world);

        for (AuthenticatedActor party : java.util.List.of(world.issuerActor(), world.applicantActor(),
                world.beneficiaryActor())) {
            Guarantee readable = ActorContextRunner.asActor(party, () -> registryService
                    .requireAccessible(guarantee.getId(), AuthenticatedActor.Permissions.GUARANTEE_READ));
            assertThat(readable.getId()).isEqualTo(guarantee.getId());
        }
    }

    @Test
    @DisplayName("Amendment creates a new superseding version and preserves the previous one")
    void amendmentCreatesNewVersion() {
        World world = newWorld("AMEND1");
        Guarantee guarantee = issueGuarantee(world);

        AmendGuaranteeRequest request = new AmendGuaranteeRequest(BigDecimal.valueOf(1_200_000), "ETB",
                LocalDate.now().plusDays(2), LocalDate.now().plusDays(180), "Partial reduction per clause 7",
                "AMEND-CONF-1", null, null);

        Guarantee amended = ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.amend(guarantee.getId(), request));

        assertThat(amended.getOutstandingAmount()).isEqualByComparingTo("1200000");
        assertThat(amended.getCurrentVersion()).isEqualTo(2);
        var versions = registryService.versions(guarantee.getId());
        assertThat(versions).hasSize(2);
        // Signed versions are append-only, so the superseded row is preserved exactly as signed.
        assertThat(versions.get(0).getVersionNumber()).isEqualTo(1);
        assertThat(versions.get(0).getAmount()).isEqualByComparingTo("1500000");
        assertThat(versions.get(1).getVersionNumber()).isEqualTo(2);
        assertThat(versions.get(1).getSupersedesVersionNumber()).isEqualTo(1);
        assertThat(versions.get(1).getAmount()).isEqualByComparingTo("1200000");
        assertThat(amended.getCurrentVersion()).isEqualTo(2);
    }

    @Test
    @DisplayName("An amendment may not increase the guaranteed amount")
    void amendmentCannotIncreaseAmount() {
        World world = newWorld("AMEND2");
        Guarantee guarantee = issueGuarantee(world);

        AmendGuaranteeRequest request = new AmendGuaranteeRequest(BigDecimal.valueOf(9_000_000), "ETB",
                LocalDate.now().plusDays(2), LocalDate.now().plusDays(180), "increase", "CONF", null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.amend(guarantee.getId(), request)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("An applicant may not amend the issuer's instrument")
    void applicantCannotAmend() {
        World world = newWorld("AMEND3");
        Guarantee guarantee = issueGuarantee(world);
        AmendGuaranteeRequest request = new AmendGuaranteeRequest(BigDecimal.valueOf(1_000_000), "ETB",
                LocalDate.now().plusDays(2), LocalDate.now().plusDays(180), "reduce", "CONF", null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.applicantActor(),
                () -> registryService.amend(guarantee.getId(), request)))
                .isInstanceOf(NgelpException.class);
    }

    @Test
    @DisplayName("Extension requires a later expiry date and produces a new version")
    void extensionRequiresLaterDate() {
        World world = newWorld("EXT1");
        Guarantee guarantee = issueGuarantee(world);

        ExtendGuaranteeRequest tooEarly = new ExtendGuaranteeRequest(guarantee.getExpiryDate(), "no-op", "CONF", null);
        assertThatThrownBy(() -> ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.extend(guarantee.getId(), tooEarly)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);

        ExtendGuaranteeRequest valid = new ExtendGuaranteeRequest(guarantee.getExpiryDate().plusDays(90),
                "Extended pending completion", "EXT-CONF", null);
        Guarantee extended = ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.extend(guarantee.getId(), valid));
        assertThat(extended.getExpiryDate()).isEqualTo(guarantee.getExpiryDate().plusDays(90));
        assertThat(registryService.versions(guarantee.getId())).hasSize(2);
    }

    @Test
    @DisplayName("Release requires beneficiary request followed by issuer confirmation (SRS 4.10)")
    void releaseRequiresIssuerConfirmation() {
        World world = newWorld("REL1");
        Guarantee guarantee = issueGuarantee(world);

        ReleaseRequestCommand command = new ReleaseRequestCommand("Contract completed", "REL-CONF", null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.beneficiaryActor(),
                () -> registryService.confirmRelease(guarantee.getId(), command)))
                .isInstanceOf(NgelpException.class);

        Guarantee requested = ActorContextRunner.asActor(world.beneficiaryActor(),
                () -> registryService.requestRelease(guarantee.getId(), command));
        assertThat(requested.getStatus()).isEqualTo(GuaranteeStatus.RELEASE_REQUESTED);

        Guarantee released = ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.confirmRelease(guarantee.getId(), command));
        assertThat(released.getStatus()).isEqualTo(GuaranteeStatus.RELEASED);
        assertThat(released.getReleasedAt()).isNotNull();
    }

    @Test
    @DisplayName("Duplicate issuer reference registration is rejected (SRS 4.6, 7.2)")
    void duplicateIssuerReferenceIsRejected() {
        World world = newWorld("DUP1");
        Guarantee guarantee = issueGuarantee(world);
        GuaranteeApplication application = applicationRepository.findById(guarantee.getApplicationId()).orElseThrow();
        application.setStatus(ApplicationStatus.APPROVED);
        applicationRepository.save(application);

        IssueGuaranteeRequest duplicate = new IssueGuaranteeRequest(application.getId(),
                guarantee.getIssuerGuaranteeNumber(), "CONF-DUP", BigDecimal.valueOf(1_000_000), "ETB",
                LocalDate.now(), LocalDate.now().plusDays(1), LocalDate.now().plusDays(90), null, null, null);

        assertThatThrownBy(() -> ActorContextRunner.asActor(world.issuerActor(),
                () -> registryService.issue(duplicate)))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.DUPLICATE_REFERENCE);
    }
}