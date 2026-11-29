package et.nlt.ngelp.modules.products;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.security.AuthenticationSupport;
import et.nlt.ngelp.modules.products.domain.GuaranteeProduct;
import et.nlt.ngelp.modules.products.domain.GuaranteeProductVersion;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Configurable guarantee product catalogue (SRS 4.3, 5.1-5.12, WP-019).
 *
 * <p>Legal terms, amounts, eligibility and approval paths are versioned configuration. Nothing in this
 * controller invents a legal requirement: a product version is only usable once a versioned rule set
 * with a recorded legal source has been published.
 */
@RestController
@RequestMapping("/api/v1/products")
@Tag(name = "Guarantee products", description = "Configurable, versioned guarantee product catalogue")
public class ProductController {

    private final ProductService productService;

    public ProductController(ProductService productService) {
        this.productService = productService;
    }

    @GetMapping
    @Operation(summary = "List the guarantee product catalogue")
    public ResponseEntity<List<ProductResponse>> list(@RequestParam(required = false) GuaranteeType type) {
        return ResponseEntity.ok(productService.list(type));
    }

    @GetMapping("/types")
    @Operation(summary = "List the twelve configurable guarantee categories")
    public ResponseEntity<List<GuaranteeTypeResponse>> types() {
        return ResponseEntity.ok(java.util.Arrays.stream(GuaranteeType.values())
                .map(t -> new GuaranteeTypeResponse(t.name(), t.getDisplayName(), t.code()))
                .toList());
    }

    @GetMapping("/{code}")
    @Operation(summary = "Read one product with its version history")
    public ResponseEntity<ProductDetailResponse> get(@PathVariable String code) {
        return ResponseEntity.ok(productService.detail(code));
    }

    @PostMapping("/{code}/versions")
    @Operation(summary = "Publish a new effective-dated product rule version")
    public ResponseEntity<ProductVersionResponse> publishVersion(@PathVariable String code,
            @Valid @RequestBody PublishVersionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(productService.publishVersion(code, request));
    }

    public record GuaranteeTypeResponse(String code, String name, String slug) {
    }

    public record ProductResponse(UUID id, String code, String name, GuaranteeType guaranteeType, String description,
            boolean active) {

        static ProductResponse from(GuaranteeProduct product) {
            return new ProductResponse(product.getId(), product.getCode(), product.getName(), product
                    .getGuaranteeType(), product.getDescription(), product.isActive());
        }
    }

    public record ProductVersionResponse(UUID id, UUID productId, Integer versionNumber, String status,
            LocalDate effectiveFrom, LocalDate effectiveTo, String defaultCurrency, String legalSource,
            String legalSourceVersion, String rulePayload, String requiredFields, String requiredEvidence,
            String changeSummary, String publishedBy, Instant publishedAt) {

        static ProductVersionResponse from(GuaranteeProductVersion version) {
            return new ProductVersionResponse(version.getId(), version.getProductId(), version.getVersionNumber(),
                    version.getStatus().name(), version.getEffectiveFrom(), version.getEffectiveTo(),
                    version.getDefaultCurrency(), version.getLegalSource(), version.getLegalSourceVersion(),
                    version.getRulePayload(), version.getRequiredFields(), version.getRequiredEvidence(),
                    version.getChangeSummary(), version.getPublishedBy(), version.getPublishedAt());
        }
    }

    public record ProductDetailResponse(ProductResponse product, List<ProductVersionResponse> versions) {
    }

    public record PublishVersionRequest(@NotNull LocalDate effectiveFrom, @NotNull LocalDate effectiveTo,
            @NotBlank @Size(max = 3) String defaultCurrency, @NotBlank String rulePayload,
            @NotBlank String requiredFields, @NotBlank String requiredEvidence,
            @Size(max = 250) String legalSource, @Size(max = 80) String legalSourceVersion,
            @NotBlank @Size(max = 1000) String changeSummary, @NotBlank @Size(max = 2000) String impactAssessment) {
    }
}