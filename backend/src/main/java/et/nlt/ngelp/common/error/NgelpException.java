package et.nlt.ngelp.common.error;

import java.util.Map;

import org.springframework.http.HttpStatus;

/**
 * Base NGELP exception. Carries a stable {@link ErrorCode}, an optional safe caller message and
 * optional field-level validation errors. Never wrap confidential internal detail in
 * {@link #getMessage()}.
 */
public class NgelpException extends RuntimeException {

    private final ErrorCode errorCode;
    private final Map<String, String> fieldErrors;
    private final HttpStatus statusOverride;

    public NgelpException(ErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null, null);
    }

    public NgelpException(ErrorCode errorCode, String message) {
        this(errorCode, message, null, null);
    }

    public NgelpException(ErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        this(errorCode, message, fieldErrors, null);
    }

    public NgelpException(ErrorCode errorCode, String message, Map<String, String> fieldErrors,
            HttpStatus statusOverride) {
        super(message);
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
        this.statusOverride = statusOverride;
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public Map<String, String> getFieldErrors() {
        return fieldErrors;
    }

    public HttpStatus getStatus() {
        return statusOverride != null ? statusOverride : errorCode.getStatus();
    }

    public static NgelpException notFound(String message) {
        return new NgelpException(ErrorCode.NOT_FOUND, message);
    }

    public static NgelpException forbidden(String message) {
        return new NgelpException(ErrorCode.FORBIDDEN, message);
    }

    public static NgelpException invalidTransition(String message) {
        return new NgelpException(ErrorCode.INVALID_STATE_TRANSITION, message);
    }
}