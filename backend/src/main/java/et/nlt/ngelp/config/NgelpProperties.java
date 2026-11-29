package et.nlt.ngelp.config;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Environment-driven NGELP configuration. No secret has a default value; missing secrets must
 * fail fast at startup outside of explicitly declared development profiles.
 */
@ConfigurationProperties(prefix = "ngelp")
public class NgelpProperties {

    private final Cors cors = new Cors();
    private final Registry registry = new Registry();
    private final Expiry expiry = new Expiry();
    private final Verification verification = new Verification();
    private final Security security = new Security();

    public Cors getCors() {
        return cors;
    }

    public Registry getRegistry() {
        return registry;
    }

    public Expiry getExpiry() {
        return expiry;
    }

    public Verification getVerification() {
        return verification;
    }

    public Security getSecurity() {
        return security;
    }

    public static class Cors {
        /** Allowed browser origins. Empty list disables cross-origin browser access. */
        private List<String> allowedOrigins = new ArrayList<>();

        public List<String> getAllowedOrigins() {
            return allowedOrigins;
        }

        public void setAllowedOrigins(List<String> allowedOrigins) {
            this.allowedOrigins = allowedOrigins;
        }
    }

    public static class Registry {
        /** Prefix for the non-reusable national registry reference. */
        private String referencePrefix = "NGE-GT";
        /** Prefix for application references. */
        private String applicationPrefix = "NGE-APP";
        /** Prefix for dispute case references (SRS 4.20, format DR-YYYY-NNNNNN). */
        private String disputePrefix = "DR";

        public String getReferencePrefix() {
            return referencePrefix;
        }

        public void setReferencePrefix(String referencePrefix) {
            this.referencePrefix = referencePrefix;
        }

        public String getApplicationPrefix() {
            return applicationPrefix;
        }

        public void setApplicationPrefix(String applicationPrefix) {
            this.applicationPrefix = applicationPrefix;
        }

        public String getDisputePrefix() {
            return disputePrefix;
        }

        public void setDisputePrefix(String disputePrefix) {
            this.disputePrefix = disputePrefix;
        }
    }

    public static class Expiry {
        /** Alert thresholds in days before instrument expiry (SRS 4.10). */
        private List<Integer> alertDaysBefore = List.of(30, 15, 7, 3, 1);

        public List<Integer> getAlertDaysBefore() {
            return alertDaysBefore;
        }

        public void setAlertDaysBefore(List<Integer> alertDaysBefore) {
            this.alertDaysBefore = alertDaysBefore;
        }
    }

    public static class Verification {
        /** Maximum number of public verification lookups per IP per minute. */
        private int publicLookupsPerMinute = 30;

        public int getPublicLookupsPerMinute() {
            return publicLookupsPerMinute;
        }

        public void setPublicLookupsPerMinute(int publicLookupsPerMinute) {
            this.publicLookupsPerMinute = publicLookupsPerMinute;
        }
    }

    public static class Security {
        /**
         * Enables locally signed development tokens. MUST remain false outside dev/test so that
         * only Keycloak-issued tokens are accepted in staging and production.
         */
        private boolean devTokenEnabled = false;

        /**
         * Secret used only when {@link #devTokenEnabled} is true. No default; startup fails
         * when the dev token issuer is enabled without an explicit secret.
         */
        private String devTokenSecret;

        private Duration accessTokenTtl = Duration.ofMinutes(15);

        public boolean isDevTokenEnabled() {
            return devTokenEnabled;
        }

        public void setDevTokenEnabled(boolean devTokenEnabled) {
            this.devTokenEnabled = devTokenEnabled;
        }

        public String getDevTokenSecret() {
            return devTokenSecret;
        }

        public void setDevTokenSecret(String devTokenSecret) {
            this.devTokenSecret = devTokenSecret;
        }

        public Duration getAccessTokenTtl() {
            return accessTokenTtl;
        }

        public void setAccessTokenTtl(Duration accessTokenTtl) {
            this.accessTokenTtl = accessTokenTtl;
        }
    }
}