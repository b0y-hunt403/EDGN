package et.nlt.ngelp.common.persistence;

import java.time.Instant;

import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.util.CorrelationId;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;

/** Stamps creation/update actor and correlation metadata from the trusted request context. */
public class AuditStampListener {

    @PrePersist
    void onPersist(Object entity) {
        if (!(entity instanceof BaseEntity base)) {
            return;
        }
        Instant now = Instant.now();
        base.setCreatedAt(now);
        base.setUpdatedAt(now);
        base.setCorrelationId(CorrelationId.getOrCreate());
        String actorId = actorId();
        if (actorId != null) {
            base.setCreatedBy(actorId);
            base.setUpdatedBy(actorId);
        }
    }

    @PreUpdate
    void onUpdate(Object entity) {
        if (!(entity instanceof BaseEntity base)) {
            return;
        }
        base.setUpdatedAt(Instant.now());
        String actorId = actorId();
        if (actorId != null) {
            base.setUpdatedBy(actorId);
        }
    }

    private static String actorId() {
        try {
            AuthenticatedActor actor = ActorResolver.current();
            return actor.subject();
        } catch (RuntimeException ex) {
            // Scheduled jobs and migration tooling run without an authentication context.
            return null;
        }
    }
}