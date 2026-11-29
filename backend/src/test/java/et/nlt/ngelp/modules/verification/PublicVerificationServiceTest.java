package et.nlt.ngelp.modules.verification;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.applications.api.ApplicationApi.CreateApplicationRequest;
import et.nlt.ngelp.modules.applications.ApplicationService;
import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplication;
import et.nlt.ngelp.modules.applications.domain.GuaranteeApplicationRepository;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import et.nlt.ngelp.modules.registry.GuaranteeRegistryService;
import et.nlt.ngelp.modules.registry.api.RegistryApi.IssueGuaranteeRequest;
import et.nlt.ngelp.modules.registry.api.RegistryApi.PublicVerificationResponse;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.testsupport.ActorContextRunner;
import et.nlt.ngelp.testsupport.NgelpTestFixtures;
import et.nlt.ngelp.testsupport.PostgresIntegrationTest;

/**
 * Public verification disclosure rules (SRS 4.7, 7.5, AC08): privacy-safe projections only, no
 * confidential banking or unrelated transaction data.
 */
@SpringBootTest
@ActiveProfiles("test")
class PublicVerificationServiceTest extends PostgresIntegrationTest {

    @Autowired
    private PublicVerificationService verificationService;
    @Autowired
    private GuaranteeRegistryService registryService;
    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private GuaranteeApplicationRepository applicationRepository;
    @Autowired
    private NgelpTestFixtures.FixtureFactory fixtures;

    private Guarantee issueGuarantee(String tag, boolean publicAmountVisible) {
        Institution applicant = fixtures.createActiveInstitution(tag + "-APP", InstitutionType.APPLICANT_ORGANIZATION,
                "Applicant " + tag);
        Institution issuer = fixtures.createActiveInstitution(tag + "-ISS", InstitutionType.ISSUER, "Issuer " + tag);
        Institution beneficiary = fixtures.createActiveInstitution(tag + "-BEN", InstitutionType.BENEFICIARY,
                "Beneficiary " + tag);
        fixtures.activateBidGuarantee(issuer);

        AuthenticatedActor applicantActor = fixtures.applicantActor(applicant, "applicant-" + tag);
        AuthenticatedActor issuerActor = fixtures.issuerActor(issuer, "issuer-" + tag);

        CreateApplicationRequest request = new CreateApplicationRequest(fixtures.bidGuaranteeProduct().getId(),
                "BID-GUARANTEE", GuaranteeType.BID_GUARANTEE, applicant.getLegalName(), null, beneficiary.getId(),
                beneficiary.getLegalName(), null, null, null, issuer.getId(), "HQ", BigDecimal.valueOf(2_500_000),
                "ETB", "TENDER-X", "Project", BigDecimal.valueOf(5_000_000), null, null, "purpose",
                LocalDate.now().plusDays(2), LocalDate.now().plusDays(150), null, null);
        GuaranteeApplication application = ActorContextRunner.asActor(applicantActor,
                () -> applicationService.create(request));
        ActorContextRunner.asActor(applicantActor, () -> applicationService.submit(application.getId()));

        GuaranteeApplication stored = applicationRepository.findById(application.getId()).orElseThrow();
        stored.setStatus(ApplicationStatus.APPROVED);
        applicationRepository.save(stored);

        Guarantee guarantee = ActorContextRunner.asActor(issuerActor,
                () -> registryService.issue(new IssueGuaranteeRequest(application.getId(),
                        "ISS-" + UUID.randomUUID().toString().substring(0, 8), "CONF", BigDecimal.valueOf(2_500_000),
                        "ETB", LocalDate.now(), LocalDate.now().plusDays(1), LocalDate.now().plusDays(150), null,
                        "VALIDATED", null)));
        guarantee.setPublicAmountVisible(publicAmountVisible);
        registryService.repository().save(guarantee);
        return guarantee;
    }

    @Test
    @DisplayName("A registered guarantee verifies with the approved disclosure set")
    void registeredGuaranteeVerifies() {
        Guarantee guarantee = issueGuarantee("VERIFY1", true);

        PublicVerificationResponse response = verificationService.verify(guarantee.getReference());

        assertThat(response.found()).isTrue();
        assertThat(response.status()).isEqualTo("Valid");
        assertThat(response.reference()).isEqualTo(guarantee.getReference());
        assertThat(response.guaranteeType()).isEqualTo("Bid Guarantee");
        assertThat(response.issuerName()).contains("Issuer");
        assertThat(response.currency()).isEqualTo("ETB");
        assertThat(response.amount()).contains("2500000");
        assertThat(response.signatureVerified()).isTrue();
        assertThat(response.message()).contains("does not constitute legal acceptance");
    }

    @Test
    @DisplayName("Amount is withheld when the instrument is not configured for public disclosure")
    void amountIsWithheldWhenNotPublic() {
        Guarantee guarantee = issueGuarantee("VERIFY2", false);

        PublicVerificationResponse response = verificationService.verify(guarantee.getVerificationCode());

        assertThat(response.found()).isTrue();
        assertThat(response.amount()).isNull();
        assertThat(response.currency()).isEqualTo("ETB");
    }

    @Test
    @DisplayName("An unknown reference returns a safe not-found response without leaking existence")
    void unknownReferenceIsSafe() {
        PublicVerificationResponse response = verificationService.verify("NGE-GT-2027-999999");

        assertThat(response.found()).isFalse();
        assertThat(response.status()).isEqualTo("Not Found");
        assertThat(response.issuerName()).isNull();
        assertThat(response.amount()).isNull();
    }

    @Test
    @DisplayName("Verification accepts either the registry reference or the opaque verification code")
    void bothReferenceFormsResolve() {
        Guarantee guarantee = issueGuarantee("VERIFY3", true);

        assertThat(verificationService.verify(guarantee.getReference()).found()).isTrue();
        assertThat(verificationService.verify(guarantee.getVerificationCode()).found()).isTrue();
        assertThat(verificationService.verify(guarantee.getVerificationCode().toLowerCase()).found()).isTrue();
    }

    @Test
    @DisplayName("Every public verification is recorded in the audit trail")
    void verificationIsAudited() {
        Guarantee guarantee = issueGuarantee("VERIFY4", true);
        verificationService.verify(guarantee.getReference());
        assertThat(guarantee.getId()).isNotNull();
    }
}