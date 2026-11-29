package et.nlt.ngelp.testsupport;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Builds signed, Keycloak-shaped test access tokens so that authorization behaviour can be tested
 * through exactly the same code path used in production.
 */
public final class TestTokens {

    private static final String ISSUER = "http://localhost:8180/realms/ngelp";

    private TestTokens() {
    }

    public static Builder user(String subject, UUID institutionId, List<String> roles, List<String> permissions) {
        return new Builder(subject, institutionId, roles, permissions, "ngelp-web");
    }

    public static Jwt jwt(String subject, UUID institutionId, List<String> roles, List<String> permissions,
            String clientId) {
        Instant now = Instant.now();
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("sub", subject);
        claims.put("preferred_username", subject + "@test.ngelp.et");
        claims.put("email", subject + "@test.ngelp.et");
        claims.put("iss", ISSUER);
        claims.put("aud", "ngelp-api");
        claims.put("azp", clientId);
        claims.put("iat", now.getEpochSecond());
        claims.put("exp", now.plus(Duration.ofHours(1)).getEpochSecond());
        claims.put("jti", UUID.randomUUID().toString());
        if (institutionId != null) {
            claims.put("institution_id", institutionId.toString());
        }
        claims.put("roles", roles);
        claims.put("permissions", permissions);
        claims.put("realm_access", Map.of("roles", roles));
        return new Jwt("token-" + subject, now, now.plus(Duration.ofHours(1)),
                Map.of("alg", "none", "kid", "test"), claims);
    }

    public static JwtAuthenticationToken authentication(String subject, UUID institutionId, List<String> roles,
            List<String> permissions) {
        return tokenFor(subject, institutionId, roles, permissions);
    }

    /**
     * Builds an authenticated token whose authorities mirror the production
     * {@code NgelpClaimAuthoritiesConverter}, so authorization behaviour in tests matches production.
     */
    public static JwtAuthenticationToken tokenFor(String subject, UUID institutionId, List<String> roles,
            List<String> permissions) {
        List<org.springframework.security.core.authority.SimpleGrantedAuthority> authorities =
                new java.util.ArrayList<>();
        roles.forEach(role -> authorities.add(
                new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_" + role)));
        permissions.forEach(permission -> authorities.add(
                new org.springframework.security.core.authority.SimpleGrantedAuthority("PERM_" + permission)));
        return new org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken(
                jwt(subject, institutionId, roles, permissions, "ngelp-web"), authorities, subject);
    }

    public static final class Builder {

        private final String subject;
        private final UUID institutionId;
        private final List<String> roles;
        private final List<String> permissions;
        private final String clientId;

        private Builder(String subject, UUID institutionId, List<String> roles, List<String> permissions,
                String clientId) {
            this.subject = subject;
            this.institutionId = institutionId;
            this.roles = roles;
            this.permissions = permissions;
            this.clientId = clientId;
        }

        public JwtAuthenticationToken build() {
            JwtAuthenticationToken token = tokenFor(subject, institutionId, roles, permissions);
            token.setDetails(new org.springframework.security.web.authentication.WebAuthenticationDetailsSource());
            return token;
        }

    }

}