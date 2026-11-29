package et.nlt.ngelp.common.security;

import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;

/**
 * Resolves the {@link AuthenticatedActor} from the validated authentication context.
 *
 * <p>Claim contract (agreed with the Keycloak realm/client mappers):
 * <ul>
 * <li>{@code sub} - user or service identifier</li>
 * <li>{@code preferred_username} / {@code email}</li>
 * <li>{@code institution_id} - UUID of the owning institution for institution-scoped identities</li>
 * <li>{@code realm_access.roles} - platform role names</li>
 * <li>{@code resource_access.ngelp.roles} - institution-scoped role names</li>
 * <li>{@code permissions} - granted {@code module:action} authorities</li>
 * <li>{@code azp} / {@code client_id} - calling client</li>
 * <li>{@code jti} - token identifier</li>
 * </ul>
 */
public final class ActorResolver {

    private ActorResolver() {
    }

    public static AuthenticatedActor current() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new NgelpException(ErrorCode.UNAUTHENTICATED);
        }
        return from(authentication);
    }

    public static AuthenticatedActor from(Authentication authentication) {
        if (authentication instanceof JwtAuthenticationToken jwtAuthenticationToken) {
            return fromJwt(jwtAuthenticationToken);
        }
        if (authentication.getPrincipal() instanceof OidcUser oidcUser) {
            return fromClaims(oidcUser.getSubject(), oidcUser.getClaims(), oidcUser.getAuthorities().stream()
                    .map(a -> a.getAuthority()).toList(), null, null);
        }
        if (authentication.getPrincipal() instanceof Jwt jwt) {
            return fromJwt(new JwtAuthenticationToken(jwt));
        }
        // Fallback used by Spring Security test support (TestingAuthenticationToken).
        Set<String> authorities = new LinkedHashSet<>();
        authentication.getAuthorities().forEach(a -> authorities.add(a.getAuthority()));
        return new AuthenticatedActor(authentication.getName(), null, null, Set.of(), authorities, null, null);
    }

    private static AuthenticatedActor fromJwt(JwtAuthenticationToken token) {
        Jwt jwt = token.getToken();
        Set<String> authorities = new LinkedHashSet<>();
        token.getAuthorities().forEach(a -> authorities.add(a.getAuthority()));
        return fromClaims(jwt.getSubject(), jwt.getClaims(), authorities,
                clientId(jwt.getClaims()), jwt.getId());
    }

    private static AuthenticatedActor fromClaims(String subject, java.util.Map<String, Object> claims,
            java.util.Collection<String> authorities, String clientId, String tokenId) {
        String email = firstNonBlank(asString(claims.get("preferred_username")), asString(claims.get("email")));
        UUID institutionId = parseUuid(asString(claims.get("institution_id")));

        Set<String> roles = new LinkedHashSet<>();
        collectRoles(claims.get("realm_access"), roles);
        collectRoles(claims.get("resource_access"), roles);
        if (claims.get("roles") instanceof Iterable<?> iterable) {
            iterable.forEach(r -> roles.add(String.valueOf(r)));
        }

        Set<String> permissions = new LinkedHashSet<>();
        if (claims.get("permissions") instanceof Iterable<?> iterable) {
            iterable.forEach(p -> permissions.add(String.valueOf(p)));
        }
        authorities.forEach(authority -> {
            if (authority.startsWith("SCOPE_")) {
                permissions.add(authority.substring("SCOPE_".length()));
            }
        });

        return new AuthenticatedActor(subject, email, institutionId, roles, permissions, clientId, tokenId);
    }

    @SuppressWarnings("unchecked")
    private static void collectRoles(Object accessClaims, Set<String> roles) {
        if (!(accessClaims instanceof java.util.Map<?, ?> map)) {
            return;
        }
        Object roleClaim = map.get("roles");
        if (roleClaim instanceof Iterable<?> iterable) {
            iterable.forEach(r -> roles.add(String.valueOf(r)));
        }
    }

    private static String clientId(java.util.Map<String, Object> claims) {
        String azp = asString(claims.get("azp"));
        if (azp != null) {
            return azp;
        }
        Object clientId = claims.get("client_id");
        return clientId == null ? null : String.valueOf(clientId);
    }

    private static String asString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static UUID parseUuid(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException ex) {
            throw new NgelpException(ErrorCode.INVALID_TOKEN, "Token contains an invalid institution binding");
        }
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return null;
    }
}