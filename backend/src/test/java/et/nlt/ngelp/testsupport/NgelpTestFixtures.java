package et.nlt.ngelp.testsupport;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.identity.domain.RoleCatalog;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivation;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivationRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;
import et.nlt.ngelp.modules.institutions.domain.InstitutionStatus;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.modules.products.domain.GuaranteeProduct;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersionRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;

/** Deterministic fixtures for integration tests. */
@TestConfiguration
public class NgelpTestFixtures {

    public static final List<String> ISSUER_PERMISSIONS = List.of(
            "institution:read", "product:read", "application:read", "application:create", "application:submit",
            "application:review", "approval:read", "approval:decide", "guarantee:read", "guarantee:issue",
            "guarantee:administer", "guarantee:verify", "document:read", "document:upload", "lifecycle:request",
            "lifecycle:decide", "claim:read", "claim:decide", "dispute:read", "dispute:manage", "dispute:decide",
            "eligibility:read", "procurement:read", "report:read", "audit:read");

    public static final List<String> APPLICANT_PERMISSIONS = List.of(
            "institution:read", "product:read", "application:read", "application:create", "application:submit",
            "guarantee:read", "guarantee:verify", "document:read", "document:upload", "lifecycle:request",
            "claim:read", "dispute:read", "dispute:manage", "eligibility:read", "procurement:read");

    public static final List<String> BENEFICIARY_PERMISSIONS = List.of(
            "institution:read", "guarantee:read", "guarantee:verify", "document:read", "document:upload",
            "claim:read", "claim:submit", "lifecycle:request", "dispute:read", "dispute:manage",
            "eligibility:read", "procurement:read", "report:read", "application:read");

    public static final List<String> PLATFORM_OPERATOR_PERMISSIONS = List.of(
            "institution:read", "institution:manage", "institution:activate", "user:read", "product:read",
            "product:manage", "application:read", "approval:read", "guarantee:read", "guarantee:verify",
            "document:read", "claim:read", "dispute:read", "eligibility:read", "procurement:read", "audit:read",
            "report:read", "report:export", "integration:read", "integration:administer", "admin:configure");

    @Bean
    FixtureFactory fixtures(InstitutionRepository institutionRepository,
            InstitutionProductActivationRepository activationRepository, GuaranteeProductRepository productRepository,
            GuaranteeProductVersionRepository productVersionRepository) {
        return new FixtureFactory(institutionRepository, activationRepository, productRepository,
                productVersionRepository);
    }

    /** Creates isolated institutions per test so tests never observe each other's data. */
    public static final class FixtureFactory {

        private final InstitutionRepository institutions;
        private final InstitutionProductActivationRepository activations;
        private final GuaranteeProductRepository products;
        private final GuaranteeProductVersionRepository versions;

        FixtureFactory(InstitutionRepository institutions, InstitutionProductActivationRepository activations,
                GuaranteeProductRepository products, GuaranteeProductVersionRepository versions) {
            this.institutions = institutions;
            this.activations = activations;
            this.products = products;
            this.versions = versions;
        }

        public Institution createActiveInstitution(String prefix, InstitutionType type, String name) {
            Institution institution = new Institution();
            institution.setCode(prefix + "-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
            institution.setLegalName(name);
            institution.setInstitutionType(type);
            institution.setStatus(InstitutionStatus.ACTIVE);
            institution.setRegistrationNumber("REG-" + UUID.randomUUID().toString().substring(0, 8));
            institution.setActivatedAt(java.time.Instant.now());
            return institutions.save(institution);
        }

        /** Activates the Bid Guarantee for the issuer, as required before routing an application. */
        public GuaranteeProductVersion activateBidGuarantee(Institution issuer) {
            GuaranteeProduct product = products.findByCode("BID-GUARANTEE").orElseThrow();
            GuaranteeProductVersion version = versions
                    .findEffective(product.getId(), LocalDate.now().plusDays(1)).stream().findFirst()
                    .orElseGet(() -> versions.findByProductIdOrderByVersionNumberDesc(product.getId()).get(0));

            InstitutionProductActivation activation = activations
                    .findByInstitutionIdAndProductId(issuer.getId(), product.getId())
                    .orElseGet(() -> {
                        InstitutionProductActivation created = new InstitutionProductActivation();
                        created.setInstitutionId(issuer.getId());
                        created.setProductId(product.getId());
                        return created;
                    });
            activation.setProductVersionId(version.getId());
            activation.setEligible(true);
            activation.setActive(true);
            activation.setApprovedBy("test-fixture");
            activation.setApprovedAt(java.time.Instant.now());
            activation.setDecisionReason("Test activation");
            activations.save(activation);
            return version;
        }

        public GuaranteeProduct bidGuaranteeProduct() {
            return products.findByCode("BID-GUARANTEE").orElseThrow();
        }

        public AuthenticatedActor issuerActor(Institution institution, String subject) {
            return new AuthenticatedActor(subject, subject + "@issuer.test", institution.getId(),
                    java.util.Set.of(RoleCatalog.ISSUER_MAKER, RoleCatalog.ISSUER_CHECKER,
                            RoleCatalog.ISSUER_APPROVER, RoleCatalog.ISSUER_SIGNATORY,
                            RoleCatalog.INSTITUTION_ADMIN),
                    java.util.Set.copyOf(ISSUER_PERMISSIONS), "ngelp-web", "test-token");
        }

        public AuthenticatedActor applicantActor(Institution institution, String subject) {
            return new AuthenticatedActor(subject, subject + "@applicant.test", institution.getId(),
                    java.util.Set.of(RoleCatalog.APPLICANT), java.util.Set.copyOf(APPLICANT_PERMISSIONS),
                    "ngelp-web", "test-token");
        }

        public AuthenticatedActor beneficiaryActor(Institution institution, String subject) {
            return new AuthenticatedActor(subject, subject + "@beneficiary.test", institution.getId(),
                    java.util.Set.of(RoleCatalog.BENEFICIARY, RoleCatalog.BENEFICIARY_OFFICER),
                    java.util.Set.copyOf(BENEFICIARY_PERMISSIONS), "ngelp-web", "test-token");
        }

        public AuthenticatedActor operatorActor(String subject) {
            return new AuthenticatedActor(subject, subject + "@operator.test", null,
                    java.util.Set.of(RoleCatalog.PLATFORM_OPERATOR),
                    java.util.Set.copyOf(PLATFORM_OPERATOR_PERMISSIONS), "ngelp-web", "test-token");
        }
    }

    public static GuaranteeType defaultType() {
        return GuaranteeType.BID_GUARANTEE;
    }
}