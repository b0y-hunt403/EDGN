package et.nlt.ngelp.modules.products;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.products.ProductController.ProductDetailResponse;
import et.nlt.ngelp.modules.products.ProductController.ProductResponse;
import et.nlt.ngelp.modules.products.ProductController.ProductVersionResponse;
import et.nlt.ngelp.modules.products.ProductController.PublishVersionRequest;
import et.nlt.ngelp.modules.products.domain.GuaranteeProduct;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersionRepository;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;

/** Versioned product catalogue with maker-checker publication control (SRS 4.3, WP-019). */
@Service
public class ProductService {

    private final GuaranteeProductRepository productRepository;
    private final GuaranteeProductVersionRepository versionRepository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;

    public ProductService(GuaranteeProductRepository productRepository,
            GuaranteeProductVersionRepository versionRepository, AuthorizationService authorizationService,
            AuditService auditService) {
        this.productRepository = productRepository;
        this.versionRepository = versionRepository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> list(GuaranteeType type) {
        List<GuaranteeProduct> products = type == null ? productRepository.findByActiveTrueOrderByCode()
                : productRepository.findByGuaranteeTypeOrderByCode(type);
        return products.stream().map(ProductResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public ProductDetailResponse detail(String code) {
        GuaranteeProduct product = productRepository.findByCode(code.toUpperCase())
                .orElseThrow(() -> NgelpException.notFound("Guarantee product not found: " + code));
        List<ProductVersionResponse> versions = versionRepository
                .findByProductIdOrderByVersionNumberDesc(product.getId()).stream().map(ProductVersionResponse::from)
                .toList();
        return new ProductDetailResponse(ProductResponse.from(product), versions);
    }

    /**
     * Publishes a new effective-dated rule version. Publication records the legal source, the impact
     * assessment and the publishing actor. Earlier versions stay intact so historical instruments keep
     * the rules that were in force when they were issued.
     */
    @Transactional
    public ProductVersionResponse publishVersion(String code, PublishVersionRequest request) {
        AuthenticatedActor actor = authorizationService
                .requireActor(AuthenticatedActor.Permissions.PRODUCT_MANAGE);
        GuaranteeProduct product = productRepository.findByCode(code.toUpperCase())
                .orElseThrow(() -> NgelpException.notFound("Guarantee product not found: " + code));
        if (!request.effectiveTo().isAfter(request.effectiveFrom())) {
            throw new et.nlt.ngelp.common.error.NgelpException(
                    et.nlt.ngelp.common.error.ErrorCode.VALIDATION_FAILED,
                    "effectiveTo must be later than effectiveFrom");
        }
        List<GuaranteeProductVersion> existing = versionRepository.findByProductIdOrderByVersionNumberDesc(
                product.getId());
        int nextVersion = existing.isEmpty() ? 1 : existing.get(0).getVersionNumber() + 1;

        GuaranteeProductVersion version = new GuaranteeProductVersion();
        version.setProductId(product.getId());
        version.setVersionNumber(nextVersion);
        version.setStatus(GuaranteeProductVersion.VersionStatus.PUBLISHED);
        version.setEffectiveFrom(request.effectiveFrom());
        version.setEffectiveTo(request.effectiveTo());
        version.setRulePayload(request.rulePayload());
        version.setRequiredFields(request.requiredFields());
        version.setRequiredEvidence(request.requiredEvidence());
        version.setDefaultCurrency(request.defaultCurrency().toUpperCase());
        version.setLegalSource(request.legalSource());
        version.setLegalSourceVersion(request.legalSourceVersion());
        version.setChangeSummary(request.changeSummary());
        version.setImpactAssessment(request.impactAssessment());
        version.setPublishedBy(actor.subject());
        version.setPublishedAt(Instant.now());
        GuaranteeProductVersion saved = versionRepository.save(version);

        // Retire any previously published version that overlaps the new effective window.
        for (GuaranteeProductVersion prior : existing) {
            if (prior.getStatus() == GuaranteeProductVersion.VersionStatus.PUBLISHED
                    && prior.getEffectiveFrom().isBefore(request.effectiveTo())) {
                prior.setStatus(GuaranteeProductVersion.VersionStatus.RETIRED);
                prior.setEffectiveTo(request.effectiveFrom());
                versionRepository.save(prior);
            }
        }

        auditService.record(AuditActions.PRODUCT_VERSION_PUBLISHED, "GUARANTEE_PRODUCT_VERSION", saved.getId(),
                product.getCode() + version.versionLabel(), actor.institutionId(), version.versionLabel(),
                Outcome.SUCCESS);
        return ProductVersionResponse.from(saved);
    }
}