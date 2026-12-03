package et.nlt.ngelp.common.util;

import java.util.UUID;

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