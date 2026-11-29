package et.nlt.ngelp.dev;

import java.util.List;

import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Hidden;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;

/** Development-only endpoints that mint local access tokens for the seeded identities. */
@Hidden
@RestController
@RequestMapping("/api/v1/dev/tokens")
@Profile("dev")
public class DevTokenController {

    private final DevTokenService tokenService;

    public DevTokenController(DevTokenService tokenService) {
        this.tokenService = tokenService;
    }

    @GetMapping("/identities")
    public ResponseEntity<List<DevTokenService.DevIdentity>> identities() {
        return ResponseEntity.ok(tokenService.identities());
    }

    @PostMapping
    public ResponseEntity<DevTokenService.TokenResponse> issue(@Valid @RequestBody TokenRequest request) {
        return ResponseEntity.ok(tokenService.issue(request.subject()));
    }

    public record TokenRequest(@NotBlank String subject) {
    }
}