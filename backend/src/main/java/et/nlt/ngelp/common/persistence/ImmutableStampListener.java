package et.nlt.ngelp.common.persistence;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import jakarta.persistence.PrePersist;

/** Stamps creation time and correlation id for append-only records. */
public class ImmutableStampListener {

    @PrePersist
    void onPersist(Object entity) {
        if (!(entity instanceof ImmutableEntity record)) {
            return;
        }
        if (record.getCreatedAt() == null) {
            record.setCreatedAt(Instant.now().truncatedTo(ChronoUnit.MICROS));
        }
        if (record.getCorrelationId() == null) {
            record.setCorrelationId(et.nlt.ngelp.common.util.CorrelationId.getOrCreate());
        }
    }
}
