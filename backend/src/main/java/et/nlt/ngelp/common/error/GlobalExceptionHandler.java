package et.nlt.ngelp.common.error;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.NoHandlerFoundException;

import et.nlt.ngelp.common.util.CorrelationId;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;

/**
 * Single consistent error contract for the whole API. Never leaks stack traces, SQL, secrets or
 * confidential institution data to the caller (SRS 7.4, 8.6).
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final String PROBLEM_BASE = "https://ngelp.et/problems/";

    @ExceptionHandler(NgelpException.class)
    public ResponseEntity<ApiError> handleNgelp(NgelpException ex, HttpServletRequest request) {
        if (ex.getStatus().is5xxServerError()) {
            log.error("NgelpException code={} path={}", ex.getErrorCode(), request.getRequestURI(), ex);
        } else {
            log.debug("NgelpException code={} path={} detail={}", ex.getErrorCode(), request.getRequestURI(),
                    ex.getMessage());
        }
        return build(ex.getErrorCode(), ex.getMessage(), ex.getStatus(), request, toFieldErrors(ex));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleBeanValidation(MethodArgumentNotValidException ex,
            HttpServletRequest request) {
        Map<String, String> fields = new LinkedHashMap<>();
        List<ApiError.FieldError> list = new ArrayList<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            String message = fieldError.getDefaultMessage() == null ? "is invalid"
                    : fieldError.getDefaultMessage();
            fields.putIfAbsent(fieldError.getField(), message);
            list.add(new ApiError.FieldError(fieldError.getField(), message, "INVALID_VALUE"));
        }
        ex.getBindingResult().getGlobalErrors()
                .forEach(e -> list.add(new ApiError.FieldError(e.getObjectName(), e.getDefaultMessage(), "INVALID")));
        return build(ErrorCode.VALIDATION_FAILED, ErrorCode.VALIDATION_FAILED.getDefaultMessage(),
                HttpStatus.BAD_REQUEST, request, list.isEmpty() ? null : list);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiError> handleConstraintViolation(ConstraintViolationException ex,
            HttpServletRequest request) {
        List<ApiError.FieldError> list = new ArrayList<>();
        ex.getConstraintViolations().forEach(v -> list.add(
                new ApiError.FieldError(String.valueOf(v.getPropertyPath()), v.getMessage(), "INVALID_VALUE")));
        return build(ErrorCode.VALIDATION_FAILED, ErrorCode.VALIDATION_FAILED.getDefaultMessage(),
                HttpStatus.BAD_REQUEST, request, list);
    }

    @ExceptionHandler({ HttpMessageNotReadableException.class, MissingServletRequestParameterException.class,
            MethodArgumentTypeMismatchException.class })
    public ResponseEntity<ApiError> handleMalformed(Exception ex, HttpServletRequest request) {
        return build(ErrorCode.MALFORMED_REQUEST, "The request could not be parsed or a required value is invalid",
                HttpStatus.BAD_REQUEST, request, null);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiError> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        return build(ErrorCode.FORBIDDEN, ErrorCode.FORBIDDEN.getDefaultMessage(), HttpStatus.FORBIDDEN, request,
                null);
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ApiError> handleAuthentication(AuthenticationException ex,
            HttpServletRequest request) {
        return build(ErrorCode.UNAUTHENTICATED, ErrorCode.UNAUTHENTICATED.getDefaultMessage(),
                HttpStatus.UNAUTHORIZED, request, null);
    }

    @ExceptionHandler(NoHandlerFoundException.class)
    public ResponseEntity<ApiError> handleNoHandler(NoHandlerFoundException ex, HttpServletRequest request) {
        return build(ErrorCode.NOT_FOUND, "No endpoint matches this request", HttpStatus.NOT_FOUND, request, null);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiError> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex,
            HttpServletRequest request) {
        return build(ErrorCode.MALFORMED_REQUEST, "HTTP method is not supported for this endpoint",
                HttpStatus.METHOD_NOT_ALLOWED, request, null);
    }

    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ApiError> handleOptimisticLock(OptimisticLockingFailureException ex,
            HttpServletRequest request) {
        return build(ErrorCode.CONCURRENT_MODIFICATION, ErrorCode.CONCURRENT_MODIFICATION.getDefaultMessage(),
                HttpStatus.CONFLICT, request, null);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiError> handleDataIntegrity(DataIntegrityViolationException ex,
            HttpServletRequest request) {
        log.warn("Data integrity violation path={} correlationId={}", request.getRequestURI(),
                CorrelationId.current(), ex);
        return build(ErrorCode.DUPLICATE_REFERENCE,
                "The request conflicts with an existing record or violates a business constraint",
                HttpStatus.CONFLICT, request, null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception ex, HttpServletRequest request) {
        log.error("Unhandled exception path={} correlationId={}", request.getRequestURI(), CorrelationId.current(), ex);
        return build(ErrorCode.INTERNAL_ERROR, ErrorCode.INTERNAL_ERROR.getDefaultMessage(),
                HttpStatus.INTERNAL_SERVER_ERROR, request, null);
    }

    private static List<ApiError.FieldError> toFieldErrors(NgelpException ex) {
        if (ex.getFieldErrors() == null || ex.getFieldErrors().isEmpty()) {
            return null;
        }
        return ex.getFieldErrors().entrySet().stream()
                .map(e -> new ApiError.FieldError(e.getKey(), e.getValue(), "INVALID_VALUE"))
                .toList();
    }

    private static ResponseEntity<ApiError> build(ErrorCode code, String detail, HttpStatus status,
            HttpServletRequest request, List<ApiError.FieldError> fieldErrors) {
        String correlationId = CorrelationId.current();
        ApiError body = new ApiError(PROBLEM_BASE + code.name().toLowerCase().replace('_', '-'), code.name(), code
                .getDefaultMessage(), detail, status.value(), correlationId, request.getRequestURI(),
                correlationId, Instant.now(), fieldErrors);
        return ResponseEntity.status(status).body(body);
    }
}