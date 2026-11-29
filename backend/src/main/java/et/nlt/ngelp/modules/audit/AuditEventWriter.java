package et.nlt.ngelp.modules.audit;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.util.CorrelationId;
import et.nlt.ngelp.modules.audit.domain.AuditEvent;
import et.nlt.ngelp.modules.audit.domain.AuditEventRepository;

/**
 * Low-level writer that appends one tamper-evident audit row per call.
 *
 * <p>Isolated in its own component so that {@link Propagation#REQUIRES_NEW} is actually applied:
 * evidence of a business transaction must survive the rollback of that transaction. Writes are
 * serialized per JVM to keep the {@code previous_hash -> entry_hash} chain contiguous; the unique
 * constraint on {@code sequence_no} remains the authoritative guard.
 */
@Component
class AuditEventWriter {

    private static final Logger log = LoggerFactory.getLogger(AuditEventWriter.class);
    static final String GENESIS_HASH = "0".repeat(64);

    private final AuditEventRepository repository;

    AuditEventWriter(AuditEventRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    synchronized AuditEvent append(AuditEvent event, ActorKindHint actorKindHint) {
        AuthenticatedActor actor = optionalActor();
        AuditEvent.ActorKind kind = actorKindHint.kind;
        if (actor == null && kind == AuditEvent.ActorKind.USER) {
            kind = AuditEvent.ActorKind.SCHEDULED_JOB;
        }
        event.setActorId(actor != null ? actor.subject() : "system");
        event.setActorEmail(actor != null ? actor.email() : null);
        event.setActorRoles(actor != null ? String.join(",", actor.roles()) : "SYSTEM");
        event.setActorKind(kind);
        // Truncate to the precision PostgreSQL preserves so the hash chain verifies after reload.
        event.setOccurredAt(Instant.now().truncatedTo(ChronoUnit.MICROS));
        event.setCreatedAt(event.getOccurredAt());
        event.setCorrelationId(CorrelationId.getOrCreate());
        applyRequestMetadata(event);

        long sequence = repository.findMaxSequenceNo() + 1;
        String previousHash = repository.findLatestEntryHash();
        if (previousHash == null) {
            previousHash = GENESIS_HASH;
        }
        event.setSequenceNo(sequence);
        event.setPreviousHash(previousHash);
        event.setEntryHash(computeHash(previousHash, event));

        try {
            return repository.saveAndFlush(event);
        } catch (RuntimeException ex) {
            log.error("AUDIT WRITE FAILED action={} objectType={} objectId={} correlationId={}", event.getAction(),
                    event.getObjectType(), event.getObjectId(), event.getCorrelationId(), ex);
            throw ex;
        }
    }

    /** Sequential (non-transactional) verification pass over the whole chain. */
    long verifyChain() {
        List<AuditEvent> events = repository.findAll(org.springframework.data.domain.Sort.by("sequenceNo"));
        String expectedPrevious = GENESIS_HASH;
        long position = 0;
        for (AuditEvent event : events) {
            position++;
            boolean matches = expectedPrevious.equals(event.getPreviousHash())
                    && computeHash(event.getPreviousHash(), event).equals(event.getEntryHash());
            if (!matches) {
                return position;
            }
            expectedPrevious = event.getEntryHash();
        }
        return 0;
    }

    static String computeHash(String previousHash, AuditEvent event) {
        String canonical = String.join("|", previousHash,
                String.valueOf(event.getSequenceNo()),
                String.valueOf(event.getActorId()),
                String.valueOf(event.getInstitutionId()),
                event.getAction(),
                event.getObjectType(),
                String.valueOf(event.getObjectId()),
                String.valueOf(event.getObjectReference()),
                event.getOutcome(),
                String.valueOf(event.getRuleVersion()),
                String.valueOf(event.getOccurredAt()),
                String.valueOf(event.getCorrelationId()));
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private void applyRequestMetadata(AuditEvent event) {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        if (attributes instanceof ServletRequestAttributes servletAttributes) {
            event.setSourceIp(servletAttributes.getRequest().getRemoteAddr());
            String agent = servletAttributes.getRequest().getHeader("User-Agent");
            if (agent != null) {
                event.setUserAgent(agent.length() > 256 ? agent.substring(0, 256) : agent);
            }
        }
    }

    private static AuthenticatedActor optionalActor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return null;
        }
        try {
            return ActorResolver.from(authentication);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    enum ActorKindHint {
        USER(AuditEvent.ActorKind.USER),
        SERVICE(AuditEvent.ActorKind.SERVICE),
        SCHEDULED_JOB(AuditEvent.ActorKind.SCHEDULED_JOB),
        EXTERNAL_SYSTEM(AuditEvent.ActorKind.EXTERNAL_SYSTEM),
        PUBLIC(AuditEvent.ActorKind.PUBLIC);

        private final AuditEvent.ActorKind kind;

        ActorKindHint(AuditEvent.ActorKind kind) {
            this.kind = kind;
        }
    }
}