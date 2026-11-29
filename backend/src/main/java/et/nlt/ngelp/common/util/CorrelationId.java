package et.nlt.ngelp.common.util;

import java.util.UUID;

/**
 * Request-scoped correlation identifier (SRS 4.17, 6.8: unique request and end-to-end correlation
 * identifiers). Backed by a thread local populated by
 * {@link et.nlt.ngelp.config.CorrelationIdFilter} and echoed on every response.
 */
public final class CorrelationId {

    public static final String HEADER = "X-Correlation-ID";
    private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();

    private CorrelationId() {
    }

    public static void set(String correlationId) {
        CURRENT.set(correlationId);
    }

    public static String current() {
        String value = CURRENT.get();
        return value == null ? "unassigned" : value;
    }

    public static String getOrCreate() {
        String value = CURRENT.get();
        if (value == null || value.isBlank()) {
            value = UUID.randomUUID().toString();
            CURRENT.set(value);
        }
        return value;
    }

    public static void clear() {
        CURRENT.remove();
    }
}