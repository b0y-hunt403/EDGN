package et.nlt.ngelp.common.security;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Trusted, server-derived representation of the authenticated caller. Built only from validated
 * token claims (Keycloak OIDC access token, or the local development token issuer). Never populated
 * from request parameters, headers or body content.
 *
 * @param subject       stable user/service identifier (token {@code sub})
 * @param email         authenticated principal e-mail, may be absent for service identities
 * @param institutionId owning institution for institution-scoped identities; {@code null} only for
 *                       platform-level identities that carry an explicit operator mandate
 * @param roles         authoritative platform/institution roles
 * @param permissions   authorities granted to the caller ({@code module:action})
 * @param clientId      token {@code azp}/{@code client_id} - identifies human vs service callers
 * @param tokenId       token identifier for revocation/step-up correlation
 */
public record AuthenticatedActor(
        String subject,
        String email,
        UUID institutionId,
        Set<String> roles,
        Set<String> permissions,
        String clientId,
        String tokenId) {

    public AuthenticatedActor {
        roles = roles == null ? Set.of() : Collections.unmodifiableSet(new LinkedHashSet<>(roles));
        permissions = permissions == null ? Set.of() : Collections.unmodifiableSet(new LinkedHashSet<>(permissions));
    }

    public boolean hasRole(String role) {
        return roles.contains(role);
    }

    public boolean hasAnyRole(String... candidates) {
        for (String candidate : candidates) {
            if (roles.contains(candidate)) {
                return true;
            }
        }
        return false;
    }

    public boolean hasPermission(String permission) {
        return permissions.contains(permission);
    }

    public boolean hasAnyPermission(String... candidates) {
        for (String candidate : candidates) {
            if (permissions.contains(candidate)) {
                return true;
            }
        }
        return false;
    }

    /**
     * A platform operator is a NEXT-LEVEL TECHNOLOGIES PLC identity operating the technical service.
     * The role grants cross-tenant <em>read and support</em> capability only; it never confers issuer
     * underwriting, issuance, claim or settlement authority (SRS 2.3, 3.1).
     */
    public boolean isPlatformOperator() {
        return roles.contains(Roles.PLATFORM_OPERATOR);
    }

    public static final class Roles {
        public static final String PLATFORM_OPERATOR = "PLATFORM_OPERATOR";
        public static final String PLATFORM_AUDITOR = "PLATFORM_AUDITOR";
        public static final String REGULATOR = "REGULATOR";
        public static final String INSTITUTION_ADMIN = "INSTITUTION_ADMIN";
        public static final String ISSUER_MAKER = "ISSUER_MAKER";
        public static final String ISSUER_CHECKER = "ISSUER_CHECKER";
        public static final String ISSUER_APPROVER = "ISSUER_APPROVER";
        public static final String ISSUER_SIGNATORY = "ISSUER_SIGNATORY";
        public static final String APPLICANT = "APPLICANT";
        public static final String BENEFICIARY = "BENEFICIARY";
        public static final String BENEFICIARY_OFFICER = "BENEFICIARY_OFFICER";
        public static final String DISPUTE_OFFICER = "DISPUTE_OFFICER";
        public static final String DISPUTE_DECISION_MAKER = "DISPUTE_DECISION_MAKER";

        private Roles() {
        }
    }

    public static final class Permissions {
        public static final String INSTITUTION_READ = "institution:read";
        public static final String INSTITUTION_MANAGE = "institution:manage";
        public static final String INSTITUTION_ACTIVATE = "institution:activate";

        public static final String USER_READ = "user:read";
        public static final String USER_MANAGE = "user:manage";

        public static final String PRODUCT_READ = "product:read";
        public static final String PRODUCT_MANAGE = "product:manage";

        public static final String APPLICATION_READ = "application:read";
        public static final String APPLICATION_CREATE = "application:create";
        public static final String APPLICATION_SUBMIT = "application:submit";
        public static final String APPLICATION_REVIEW = "application:review";

        public static final String APPROVAL_READ = "approval:read";
        public static final String APPROVAL_DECIDE = "approval:decide";

        public static final String GUARANTEE_READ = "guarantee:read";
        public static final String GUARANTEE_ISSUE = "guarantee:issue";
        public static final String GUARANTEE_ADMINISTER = "guarantee:administer";
        public static final String GUARANTEE_VERIFY = "guarantee:verify";

        public static final String DOCUMENT_READ = "document:read";
        public static final String DOCUMENT_UPLOAD = "document:upload";

        public static final String LIFECYCLE_REQUEST = "lifecycle:request";
        public static final String LIFECYCLE_DECIDE = "lifecycle:decide";

        public static final String CLAIM_READ = "claim:read";
        public static final String CLAIM_SUBMIT = "claim:submit";
        public static final String CLAIM_DECIDE = "claim:decide";

        public static final String DISPUTE_READ = "dispute:read";
        public static final String DISPUTE_MANAGE = "dispute:manage";
        public static final String DISPUTE_DECIDE = "dispute:decide";

        public static final String ELIGIBILITY_READ = "eligibility:read";
        public static final String ELIGIBILITY_ADMINISTER = "eligibility:administer";

        public static final String PROCUREMENT_READ = "procurement:read";
        public static final String PROCUREMENT_SYNC = "procurement:sync";

        public static final String AUDIT_READ = "audit:read";
        public static final String AUDIT_EXPORT = "audit:export";

        public static final String REPORT_READ = "report:read";
        public static final String REPORT_EXPORT = "report:export";

        public static final String INTEGRATION_READ = "integration:read";
        public static final String INTEGRATION_ADMINISTER = "integration:administer";

        public static final String ADMIN_CONFIGURE = "admin:configure";

        private Permissions() {
        }
    }
}