package et.nlt.ngelp.config;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Stateless resource-server security.
 *
 * <p>Identity is always established by a signed OIDC access token issued by the approved identity
 * provider (Keycloak). NGELP never stores or verifies user passwords. When the local development
 * token issuer is explicitly enabled (dev/test profiles only) tokens are validated by the same
 * {@link JwtDecoder} contract using a locally configured HMAC secret, so authorization behaviour is
 * identical in development and production.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    private final NgelpProperties properties;

    public SecurityConfig(NgelpProperties properties) {
        this.properties = properties;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, CorsConfigurationSource corsConfigurationSource)
            throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        // Public surface: health, API documentation and privacy-safe public verification.
                        .requestMatchers("/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/public/**").permitAll()
                        // Development-only token issuer (bean absent outside dev/test profiles).
                        .requestMatchers("/api/v1/dev/**").permitAll()
                        // Everything else requires an authenticated identity; object-level and
                        // institution-level checks are enforced in the service layer.
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth2 -> oauth2
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter()))
                        .authenticationEntryPoint((request, response, ex) -> {
                            response.setStatus(401);
                            response.setContentType("application/json");
                            response.getWriter().write(
                                    "{\"code\":\"UNAUTHENTICATED\",\"title\":\"Authentication required\","
                                            + "\"status\":401,\"path\":\"" + request.getRequestURI()
                                            + "\",\"detail\":\"A valid Bearer access token is required\"}");
                        }))
                .exceptionHandling(errors -> errors.accessDeniedHandler((request, response, ex) -> {
                    response.setStatus(403);
                    response.setContentType("application/json");
                    response.getWriter().write(
                            "{\"code\":\"FORBIDDEN\",\"title\":\"Permission denied\",\"status\":403,\"path\":\""
                                    + request.getRequestURI() + "\",\"detail\":\"The authenticated identity may not "
                                    + "perform this operation\"}");
                }))
;
        return http.build();
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(new NgelpClaimAuthoritiesConverter());
        converter.setPrincipalClaimName("preferred_username");
        return converter;
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> origins = properties.getCors().getAllowedOrigins();
        configuration.setAllowedOrigins(origins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "X-Correlation-ID",
                "Idempotency-Key", "If-Match"));
        configuration.setExposedHeaders(List.of("X-Correlation-ID", "Location", "ETag"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    /**
     * Token decoder. Uses Keycloak's JWKS when {@code spring.security.oauth2.resourceserver.jwt.*}
     * is configured, otherwise the explicitly enabled local development HMAC secret.
     */
    @Bean
    JwtDecoder jwtDecoder(@Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String jwkSetUri,
            @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String issuerUri) {
        if (jwkSetUri != null && !jwkSetUri.isBlank()) {
            log.info("NGELP security: validating access tokens against Keycloak JWKS {}", jwkSetUri);
            return NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build();
        }
        if (issuerUri != null && !issuerUri.isBlank()) {
            log.info("NGELP security: validating access tokens against Keycloak issuer {}", issuerUri);
            return NimbusJwtDecoder.withIssuerLocation(issuerUri).build();
        }
        if (properties.getSecurity().isDevTokenEnabled()) {
            String secret = properties.getSecurity().getDevTokenSecret();
            if (secret == null || secret.length() < 32) {
                throw new IllegalStateException(
                        "ngelp.security.dev-token-secret must be at least 32 characters when the development token "
                                + "issuer is enabled. Refusing to start with a weak or missing secret.");
            }
            log.warn("NGELP security: DEVELOPMENT token issuer active. Tokens are HMAC-signed locally. "
                    + "This must never be enabled in staging or production.");
            SecretKey key = new SecretKeySpec(secret.getBytes(java.nio.charset.StandardCharsets.UTF_8), "HmacSHA256");
            return NimbusJwtDecoder.withSecretKey(key).macAlgorithm(org.springframework.security.oauth2.jose.jws
                    .MacAlgorithm.HS256).build();
        }
        throw new IllegalStateException(
                "No token validation source configured. Set spring.security.oauth2.resourceserver.jwt.jwk-set-uri "
                        + "(or issuer-uri) for Keycloak, or enable ngelp.security.dev-token-enabled for local "
                        + "development.");
    }

    /**
     * Maps NGELP token claims onto Spring Security authorities: {@code ROLE_<ROLE>} for platform and
     * institution roles, {@code PERM_<module:action>} for granted permissions and {@code SCOPE_<scope>}
     * for OAuth scopes.
     */
    static final class NgelpClaimAuthoritiesConverter implements Converter<Jwt, Collection<GrantedAuthority>> {

        @Override
        public Collection<GrantedAuthority> convert(Jwt jwt) {
            Set<GrantedAuthority> authorities = new LinkedHashSet<>();
            addRoles(authorities, jwt.getClaim("realm_access"));
            addRoles(authorities, jwt.getClaim("resource_access"));
            addStringList(authorities, jwt.getClaim("roles"), "ROLE_");
            addStringList(authorities, jwt.getClaim("permissions"), "PERM_");
            String scope = jwt.getClaimAsString("scope");
            if (scope != null && !scope.isBlank()) {
                for (String value : scope.split("\\s+")) {
                    authorities.add(new SimpleGrantedAuthority("SCOPE_" + value));
                }
            }
            return new ArrayList<>(authorities);
        }

        @SuppressWarnings("unchecked")
        private void addRoles(Set<GrantedAuthority> authorities, Object accessClaim) {
            if (!(accessClaim instanceof java.util.Map<?, ?> map)) {
                return;
            }
            Object roles = map.get("roles");
            if (roles instanceof Collection<?> collection) {
                collection.forEach(r -> authorities.add(new SimpleGrantedAuthority("ROLE_" + r)));
            }
        }

        private void addStringList(Set<GrantedAuthority> authorities, Object claim, String prefix) {
            if (claim instanceof Collection<?> collection) {
                collection.forEach(value -> authorities.add(new SimpleGrantedAuthority(prefix + value)));
            }
        }
    }
}