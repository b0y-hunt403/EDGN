package et.nlt.ngelp.modules.registry.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;

import et.nlt.ngelp.modules.applications.api.ApplicationApi.ValidationOutcome;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.registry.domain.RegistryState;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Registry and lifecycle contracts (SRS 4.6, 4.7, 4.8, 4.10, 7.1.1). */
public final class RegistryApi {

    private RegistryApi() {
    }

    @Schema(name = "IssueGuaranteeRequest",
            description = "Issuer-confirmed issuance. Only the responsible issuer may submit this command.")
    public record IssueGuaranteeRequest(
            @NotNull UUID applicationId,
            @NotBlank @Size(max = 120) String issuerGuaranteeNumber,
            @NotBlank @Size(max = 160) String issuerConfirmationReference,
            @NotNull @DecimalMin(value = "0.01") @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
            @NotNull LocalDate issueDate,
            @NotNull LocalDate effectiveDate,
            @NotNull LocalDate expiryDate,
            @Schema(description = "Optional signed instrument document reference already uploaded")
            String signedDocumentReference,
            @Schema(description = "Recorded signature validation outcome, e.g. VALIDATED or PENDING_TRUST_SERVICE")
            String signatureValidationResult,
            @Size(max = 160) String idempotencyKey) {
    }

    @Schema(name = "AmendGuaranteeRequest")
    public record AmendGuaranteeRequest(
            @NotNull @DecimalMin(value = "0.01") @JsonSerialize(using = ToStringSerializer.class) BigDecimal newAmount,
            @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
            @NotNull LocalDate effectiveFrom,
            @NotNull LocalDate expiryDate,
            @NotBlank @Size(max = 1000) String reason,
            @NotBlank @Size(max = 160) String issuerConfirmationReference,
            @Schema(description = "Consent evidence reference required where the instrument demands it")
            String consentEvidenceReference,
            String idempotencyKey) {
    }

    @Schema(name = "ExtendGuaranteeRequest")
    public record ExtendGuaranteeRequest(
            @NotNull LocalDate requestedExpiryDate,
            @NotBlank @Size(max = 1000) String reason,
            @NotBlank @Size(max = 160) String issuerConfirmationReference,
            String idempotencyKey) {
    }

    @Schema(name = "ReleaseRequestCommand")
    public record ReleaseRequestCommand(
            @NotBlank @Size(max = 1000) String reason,
            @NotBlank @Size(max = 160) String issuerConfirmationReference,
            String idempotencyKey) {
    }

    @Schema(name = "DischargeRequestCommand")
    public record DischargeRequestCommand(
            @NotBlank @Size(max = 1000) String reason,
            @NotBlank @Size(max = 160) String issuerConfirmationReference,
            String idempotencyKey) {
    }

    @Schema(name = "GuaranteeResponse")
    public record GuaranteeResponse(
            UUID id,
            String reference,
            String verificationCode,
            String issuerName,
            String applicantName,
            UUID applicantInstitutionId,
            String beneficiaryName,
            UUID beneficiaryInstitutionId,
            String applicationReference,
            String issuerGuaranteeNumber,
            String productCode,
            String productVersionLabel,
            GuaranteeType guaranteeType,
            String guaranteeTypeName,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal outstandingAmount,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal claimedAmount,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal settledAmount,
            String currency,
            LocalDate issueDate,
            LocalDate effectiveDate,
            LocalDate expiryDate,
            GuaranteeStatus status,
            RegistryState registryState,
            String contractReference,
            String contractTitle,
            String tenderReference,
            String signatureStatus,
            boolean publicAmountVisible,
            Integer currentVersion,
            Instant issuerConfirmedAt,
            Instant releasedAt,
            Instant dischargedAt,
            Instant closedAt,
            String quarantineReason,
            long daysToExpiry,
            String rowVersion,
            Instant createdAt,
            Instant updatedAt) {
    }

    @Schema(name = "GuaranteeSummary")
    public record GuaranteeSummary(
            UUID id,
            String reference,
            String issuerName,
            String applicantName,
            String beneficiaryName,
            String guaranteeType,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            String currency,
            GuaranteeStatus status,
            RegistryState registryState,
            LocalDate issueDate,
            LocalDate expiryDate,
            long daysToExpiry,
            String signatureStatus,
            String rowVersion) {
    }

    @Schema(name = "GuaranteeVersionResponse")
    public record GuaranteeVersionResponse(
            Integer versionNumber,
            String kind,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            String currency,
            LocalDate expiryDate,
            String reason,
            String signedBy,
            String signedByRole,
            Instant signedAt,
            String documentChecksum,
            String signatureValidationResult,
            boolean current,
            Integer supersedesVersionNumber,
            String issuerConfirmationReference) {
    }

    @Schema(name = "GuaranteeStatusHistoryResponse")
    public record GuaranteeStatusHistoryResponse(String fromStatus, String toStatus, String source, String actorId,
            String reason, Instant occurredAt, String ruleVersion) {
    }

    @Schema(name = "GuaranteeDetailResponse")
    public record GuaranteeDetailResponse(GuaranteeResponse guarantee, List<GuaranteeVersionResponse> versions,
            List<GuaranteeStatusHistoryResponse> statusHistory, List<CaseEventResponse> timeline,
            ValidationOutcome validation) {
    }

    @Schema(name = "CaseEventResponse")
    public record CaseEventResponse(String eventType, String title, String description, String actorLabel,
            String fromStatus, String toStatus, Instant occurredAt, String tone) {
    }

    @Schema(name = "PublicVerificationResponse",
            description = "Privacy-safe public projection. Never exposes confidential banking or customer data.")
    public record PublicVerificationResponse(
            boolean found,
            String reference,
            String status,
            String registryState,
            String guaranteeType,
            String issuerName,
            String applicantName,
            String beneficiaryName,
            String currency,
            @Schema(description = "Present only when the instrument is configured for public amount disclosure")
            String amount,
            LocalDate issueDate,
            LocalDate expiryDate,
            String signatureStatus,
            boolean signatureVerified,
            String message,
            Instant verifiedAt) {
    }
}