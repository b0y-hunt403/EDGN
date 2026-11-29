package et.nlt.ngelp.common.error;

import java.time.Instant;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * RFC 9457 compatible error payload used for every non-2xx NGELP response (SRS 6.8: standardized
 * error codes and safe diagnostic messages).
 */
@Schema(name = "ApiError", description = "Standard NGELP error response")
public record ApiError(
        @Schema(example = "https://ngelp.gov.et/problems/invalid-state-transition") String type,
        @Schema(example = "INVALID_STATE_TRANSITION") String code,
        @Schema(example = "Operation is not permitted from the current state") String title,
        @Schema(example = "Guarantee is already discharged") String detail,
        @Schema(example = "412") int status,
        String instance,
        String path,
        @Schema(example = "01JBXYZ...") String correlationId,
        Instant timestamp,
        @Schema(description = "Field-level validation errors keyed by field name")
        List<FieldError> fieldErrors) {

    public record FieldError(String field, String message, String code) {
    }
}