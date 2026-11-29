package et.nlt.ngelp.modules.integrations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.integrations.domain.IdempotencyRecord;
import et.nlt.ngelp.modules.integrations.domain.IdempotencyRecordRepository;

/**
 * Idempotent execution of state-changing operations (SRS 8.4, 11.6).
 *
 * <p>The caller must supply {@code Idempotency-Key} for every retryable mutating endpoint. An exact
 * duplicate replays the stored result; reuse of a key with a different payload is rejected. The
 * claim row is written in a separate transaction so that a concurrent duplicate is detected even
 * while the first request is still running.
 */
@Service
public class IdempotencyService {

    private static final Logger log = LoggerFactory.getLogger(IdempotencyService.class);

    private final IdempotencyRecordRepository repository;
    private final TransactionTemplate requiresNew;
    private final AuditService auditService;

    public IdempotencyService(IdempotencyRecordRepository repository,
            org.springframework.transaction.PlatformTransactionManager transactionManager,
            AuditService auditService) {
        this.repository = repository;
        this.requiresNew = new TransactionTemplate(transactionManager);
        this.requiresNew.setPropagationBehavior(TransactionTemplate.PROPAGATION_REQUIRES_NEW);
        this.auditService = auditService;
    }

    /** Result of an idempotent command. */
    public record CommandResult<T>(T body, boolean replayed, String resourceReference) {
    }

    /**
     * Executes {@code action} at most once per (institution, operation, key).
     *
     * @param institutionId owning institution, taken from the authenticated context
     * @param operation      stable operation name, e.g. {@code APPLICATION_SUBMIT}
     * @param idempotencyKey client supplied key; must be non-blank
     * @param payload        canonical request payload used to detect conflicting reuse
     * @param action         the business operation, executed only on the first call
     */
    public <T> CommandResult<T> execute(UUID institutionId, String operation, String idempotencyKey, String payload,
            Class<T> responseType, Supplier<T> action) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new NgelpException(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
        }
        String payloadHash = sha256(payload == null ? "" : payload);

        Optional<IdempotencyRecord> alreadyPresent = lookup(institutionId, operation, idempotencyKey);
        if (alreadyPresent.isPresent()) {
            return replay(alreadyPresent.get(), payloadHash, institutionId, responseType);
        }

        if (!tryClaim(institutionId, operation, idempotencyKey, payloadHash)) {
            // A concurrent identical request won the race; replay or report its state.
            IdempotencyRecord winner = lookup(institutionId, operation, idempotencyKey)
                    .orElseThrow(() -> new NgelpException(ErrorCode.CONCURRENT_MODIFICATION,
                            "Idempotency key could not be acquired; retry shortly"));
            return replay(winner, payloadHash, institutionId, responseType);
        }

        T result;
        try {
            result = action.get();
        } catch (RuntimeException ex) {
            markFailed(institutionId, operation, idempotencyKey);
            throw ex;
        }
        complete(institutionId, operation, idempotencyKey, result);
        return new CommandResult<>(result, false, extractReference(result));
    }

    /**
     * Replays a previously completed operation, or rejects the request when the key is being reused
     * with a different payload or is still being processed.
     */
    private <T> CommandResult<T> replay(IdempotencyRecord record, String payloadHash, UUID institutionId,
            Class<T> responseType) {
        if (!record.getPayloadHash().equals(payloadHash)) {
            throw new NgelpException(ErrorCode.IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD,
                    "This Idempotency-Key was already used with a different request payload");
        }
        if (IdempotencyRecord.State.IN_PROGRESS.name().equals(record.getState())) {
            throw new NgelpException(ErrorCode.CONCURRENT_MODIFICATION,
                    "An identical request is already being processed. Retry with the same key shortly.");
        }
        if (IdempotencyRecord.State.FAILED.name().equals(record.getState())) {
            throw new NgelpException(ErrorCode.CONCURRENT_MODIFICATION,
                    "The previous attempt with this Idempotency-Key failed. Use a new key to retry.");
        }
        auditService.record(AuditActions.IDEMPOTENT_REPLAY, record.getOperation(), record.getId(),
                record.getResourceReference(), institutionId, null, Outcome.SUCCESS);
        return new CommandResult<>(deserialize(record.getResponseBody(), responseType), true,
                record.getResourceReference());
    }

    /** Attempts to claim the key. Returns {@code true} when this call inserted the claim row. */
    private boolean tryClaim(UUID institutionId, String operation, String key, String payloadHash) {
        try {
            requiresNew.executeWithoutResult(status -> {
                IdempotencyRecord record = new IdempotencyRecord();
                record.setInstitutionId(institutionId);
                record.setOperation(operation);
                record.setIdempotencyKey(key);
                record.setPayloadHash(payloadHash);
                record.setState(IdempotencyRecord.State.IN_PROGRESS.name());
                repository.saveAndFlush(record);
                log.debug("Idempotency claim acquired operation={} key={}", operation, key);
            });
            return true;
        } catch (DataIntegrityViolationException ex) {
            return false;
        }
    }

    /** Reads the claim row in its own transaction so a rolled-back writer never leaks state. */
    private Optional<IdempotencyRecord> lookup(UUID institutionId, String operation, String key) {
        return requiresNew.execute(status -> repository
                .findByInstitutionIdAndOperationAndIdempotencyKey(institutionId, operation, key));
    }

    private void complete(UUID institutionId, String operation, String key, Object result) {
        Optional<IdempotencyRecord> existing = lookup(institutionId, operation, key);
        requiresNew.executeWithoutResult(status -> existing.ifPresent(record -> {
                    record.setState(IdempotencyRecord.State.COMPLETED.name());
                    record.setResponseStatus(200);
                    record.setResponseBody(serialize(result));
                    record.setResourceReference(extractReference(result));
                    record.setCompletedAt(Instant.now());
                    repository.save(record);
                }));
    }

    private void markFailed(UUID institutionId, String operation, String key) {
        Optional<IdempotencyRecord> existing = lookup(institutionId, operation, key);
        requiresNew.executeWithoutResult(status -> existing.ifPresent(record -> {
            record.setState(IdempotencyRecord.State.FAILED.name());
            record.setCompletedAt(Instant.now());
            repository.save(record);
        }));
    }

    private static String extractReference(Object result) {
        if (result == null) {
            return null;
        }
        try {
            var method = result.getClass().getMethod("reference");
            Object value = method.invoke(result);
            return value == null ? null : String.valueOf(value);
        } catch (ReflectiveOperationException ex) {
            return null;
        }
    }

    private static String serialize(Object value) {
        try {
            return new com.fasterxml.jackson.databind.ObjectMapper()
                    .findAndRegisterModules()
                    .writeValueAsString(value);
        } catch (Exception ex) {
            return null;
        }
    }

    private static <T> T deserialize(String body, Class<T> type) {
        if (body == null) {
            return null;
        }
        try {
            return new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules().readValue(body, type);
        } catch (Exception ex) {
            throw new NgelpException(ErrorCode.INTERNAL_ERROR, "Stored idempotent result could not be replayed");
        }
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    @Transactional(readOnly = true)
    public Optional<IdempotencyRecord> find(UUID institutionId, String operation, String key) {
        return repository.findByInstitutionIdAndOperationAndIdempotencyKey(institutionId, operation, key);
    }
}