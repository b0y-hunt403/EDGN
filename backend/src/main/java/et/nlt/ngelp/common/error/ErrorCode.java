package et.nlt.ngelp.common.error;

import org.springframework.http.HttpStatus;

/**
 * Stable, machine-readable NGELP error codes (SRS 6.8, 7.4). Codes are part of the published API
 * contract and must not be renamed without a versioned change.
 */
public enum ErrorCode {

    VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "Request validation failed"),
    MALFORMED_REQUEST(HttpStatus.BAD_REQUEST, "Malformed request"),
    IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD(HttpStatus.CONFLICT,
            "Idempotency key was already used with a different payload"),
    IDEMPOTENCY_KEY_REQUIRED(HttpStatus.BAD_REQUEST, "Idempotency-Key header is required"),
    UNAUTHENTICATED(HttpStatus.UNAUTHORIZED, "Authentication required"),
    INVALID_TOKEN(HttpStatus.UNAUTHORIZED, "Access token is missing, invalid or expired"),
    FORBIDDEN(HttpStatus.FORBIDDEN, "Permission denied"),
    CROSS_TENANT_ACCESS_DENIED(HttpStatus.FORBIDDEN, "Access to another institution's record is denied"),
    OBJECT_ACCESS_DENIED(HttpStatus.FORBIDDEN, "Access to this record is denied"),
    SEPARATION_OF_DUTIES_VIOLATION(HttpStatus.FORBIDDEN, "Separation of duties prevents this action"),
    STEP_UP_AUTHENTICATION_REQUIRED(HttpStatus.FORBIDDEN, "Step-up authentication required for this action"),
    NOT_FOUND(HttpStatus.NOT_FOUND, "Resource not found"),
    GUARANTEE_NOT_FOUND(HttpStatus.NOT_FOUND, "Guarantee not found"),
    INVALID_STATE_TRANSITION(HttpStatus.CONFLICT, "Operation is not permitted from the current state"),
    DUPLICATE_REFERENCE(HttpStatus.CONFLICT, "Reference already exists"),
    ISSUER_AUTHORITY_REQUIRED(HttpStatus.FORBIDDEN,
            "Only the responsible issuer institution may perform this decision"),
    CONCURRENT_MODIFICATION(HttpStatus.CONFLICT, "Record was modified concurrently; reload and retry"),
    INTEGRATION_OUTCOME_UNKNOWN(HttpStatus.ACCEPTED,
            "Institutional outcome is not yet known; query the status endpoint"),
    INTEGRATION_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "Institutional integration unavailable"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many requests"),
    SERVICE_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "Service temporarily unavailable"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "Unexpected server error");

    private final HttpStatus status;
    private final String defaultMessage;

    ErrorCode(HttpStatus status, String defaultMessage) {
        this.status = status;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getDefaultMessage() {
        return defaultMessage;
    }
}