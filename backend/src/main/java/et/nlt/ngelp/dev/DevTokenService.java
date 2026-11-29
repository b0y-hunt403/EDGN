package et.nlt.ngelp.dev;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.config.NgelpProperties;
import et.nlt.ngelp.modules.identity.domain.PlatformUser;
import et.nlt.ngelp.modules.identity.domain.PlatformUserRepository;
import et.nlt.ngelp.modules.identity.domain.RolePermissionRepository;
import et.nlt.ngelp.modules.identity.domain.UserRoleAssignment;
import et.nlt.ngelp.modules.identity.domain.UserRoleAssignmentRepository;
import io.swagger.v3.oas.annotations.Hidden;

/**
 * Local development token issuer.
 *
 * <p>Registered only under the {@code dev} profile and only when
 * {@code ngep.security.dev-token-enabled=true}. It mints Keycloak-shaped access tokens so the whole
 * authorization path (claims -> roles -> permissions -> object-level checks) can be exercised
 * locally without running an identity provider.
 *
 * <p>This is <strong>not</strong> an authentication system: it never receives or verifies a
 * password, it resolves roles and permissions from the platform's own reference data, and it must
 * never be enabled outside local development.
 */
@Hidden
@Service
@Profile("dev")
public class DevTokenService {

    private final SecretKey key;
    private final NgelpProperties properties;
    private final PlatformUserRepository userRepository;
    private final UserRoleAssignmentRepository assignmentRepository;
    private final RolePermissionRepository rolePermissionRepository;

    public DevTokenService(NgelpProperties properties, PlatformUserRepository userRepository,
            UserRoleAssignmentRepository assignmentRepository,
            RolePermissionRepository rolePermissionRepository) {
        if (!properties.getSecurity().isDevTokenEnabled()) {
            throw new IllegalStateException(
                    "The development token issuer requires ngep.security.dev-token-enabled=true");
        }
        String secret = properties.getSecurity().getDevTokenSecret();
        if (secret == null || secret.length() < 32) {
            throw new IllegalStateException(
                    "NGELP_DEV_TOKEN_SECRET must be at least 32 characters for local development");
        }
        this.key = new SecretKeySpec(secret.getBytes(java.nio.charset.StandardCharsets.UTF_8), "HmacSHA256");
        this.properties = properties;
        this.userRepository = userRepository;
        this.assignmentRepository = assignmentRepository;
        this.rolePermissionRepository = rolePermissionRepository;
    }

    @Transactional(readOnly = true)
    public TokenResponse issue(String subject) {
        PlatformUser user = userRepository.findByIdentitySubject(subject)
                .orElseThrow(() -> new IllegalArgumentException("Unknown development identity: " + subject));
        List<UserRoleAssignment> assignments = assignmentRepository.findByUserIdAndStatus(user.getId(),
                UserRoleAssignment.AssignmentStatus.ACTIVE);
        Instant now = Instant.now();
        Set<String> roles = new LinkedHashSet<>();
        UUID institutionId = null;
        for (UserRoleAssignment assignment : assignments) {
            if (assignment.isEffective(now)) {
                roles.add(assignment.getRoleCode());
                if (institutionId == null) {
                    institutionId = assignment.getInstitutionId();
                }
            }
        }
        Set<String> permissions = new LinkedHashSet<>();
        for (String role : roles) {
            permissions.addAll(rolePermissionRepository.findPermissionsByRole(role));
        }
        return new TokenResponse(mint(subject, institutionId, List.copyOf(roles), List.copyOf(permissions)),
                "Bearer", properties.getSecurity().getAccessTokenTtl().toSeconds(), user.getEmail());
    }

    @Transactional(readOnly = true)
    public List<DevIdentity> identities() {
        List<DevIdentity> identities = new ArrayList<>();
        Instant now = Instant.now();
        for (PlatformUser user : userRepository.findAll()) {
            Set<String> roles = new LinkedHashSet<>();
            UUID institutionId = null;
            for (UserRoleAssignment assignment : assignmentRepository.findByUserIdAndStatus(user.getId(),
                    UserRoleAssignment.AssignmentStatus.ACTIVE)) {
                if (assignment.isEffective(now)) {
                    roles.add(assignment.getRoleCode());
                    if (institutionId == null) {
                        institutionId = assignment.getInstitutionId();
                    }
                }
            }
            identities.add(new DevIdentity(user.getIdentitySubject(),
                    institutionId == null ? null : institutionId.toString(), List.copyOf(roles)));
        }
        return identities;
    }

    private String mint(String subject, UUID institutionId, List<String> roles, List<String> permissions) {
        Instant now = Instant.now();
        var header = new com.nimbusds.jose.JWSHeader.Builder(com.nimbusds.jose.JWSAlgorithm.HS256)
                .type(com.nimbusds.jose.JOSEObjectType.JWT).build();
        var claims = new com.nimbusds.jwt.JWTClaimsSet.Builder()
                .subject(subject)
                .issuer("ngelp-dev")
                .audience("ngelp-api")
                .claim("preferred_username", subject)
                .claim("azp", "ngelp-web")
                .claim("jti", UUID.randomUUID().toString())
                .claim("iat", now.getEpochSecond())
                .claim("exp", now.plus(properties.getSecurity().getAccessTokenTtl()).getEpochSecond())
                .claim("roles", roles)
                .claim("permissions", permissions)
                .claim("realm_access", java.util.Map.of("roles", roles));
        if (institutionId != null) {
            claims.claim("institution_id", institutionId.toString());
        }
        var jwt = new com.nimbusds.jwt.SignedJWT(header, claims.build());
        try {
            jwt.sign(new com.nimbusds.jose.crypto.MACSigner(key.getEncoded()));
        } catch (com.nimbusds.jose.JOSEException ex) {
            throw new IllegalStateException("Could not sign the development token", ex);
        }
        return jwt.serialize();
    }

    public record DevIdentity(String subject, String institutionId, List<String> roles) {
    }

    public record TokenResponse(String accessToken, String tokenType, long expiresIn, String subject) {
    }
}