package et.nlt.ngelp.common.api;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.util.CorrelationId;
import io.swagger.v3.oas.annotations.media.Schema;

/** Standard acknowledgement envelope for commands that produce no resource body. */
@Schema(name = "AckResponse")
public record AckResponse(
        @Schema(description = "True only when the operation was durably persisted") boolean acknowledged,
        @Schema(description = "Stable reference of the affected record") String reference,
        @Schema(description = "Persisted lifecycle status after the command") String status,
        @Schema(description = "Server time the command was accepted") Instant occurredAt,
        @Schema(description = "Correlation identifier for support and audit") String correlationId) {

    public static AckResponse of(String reference, String status) {
        return new AckResponse(true, reference, status, Instant.now(), CorrelationId.getOrCreate());
    }

    public static AckResponse of(UUID id, String reference, String status) {
        return new AckResponse(true, reference, status, Instant.now(), CorrelationId.getOrCreate());
    }
}