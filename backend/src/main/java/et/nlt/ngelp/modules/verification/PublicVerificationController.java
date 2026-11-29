package et.nlt.ngelp.modules.verification;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.modules.registry.api.RegistryApi.PublicVerificationResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * Public, unauthenticated guarantee verification surface (SRS 4.7). Responses are privacy-safe and
 * rate-limited by the gateway; nothing here reveals confidential banking or customer information.
 */
@RestController
@RequestMapping("/api/v1/public/verification")
@Tag(name = "Public verification", description = "Privacy-safe public guarantee verification")
public class PublicVerificationController {

    private final PublicVerificationService verificationService;

    public PublicVerificationController(PublicVerificationService verificationService) {
        this.verificationService = verificationService;
    }

    @GetMapping("/{reference}")
    @Operation(summary = "Verify a guarantee by registry reference or verification code")
    public ResponseEntity<PublicVerificationResponse> verify(@PathVariable String reference) {
        return ResponseEntity.ok(verificationService.verify(reference));
    }
}