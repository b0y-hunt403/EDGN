package et.nlt.ngelp.modules.applications.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;

import et.nlt.ngelp.modules.applications.domain.ApplicationStatus;
import et.nlt.ngelp.modules.products.domain.GuaranteeType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Request/response contracts for the guarantee application module (SRS 4.4, 11.2). */
public final class ApplicationApi {

    private ApplicationApi() {
    }

    @Schema(name = "CreateApplicationRequest")
    public record CreateApplicationRequest(
            @NotNull UUID productId,
            @NotBlank @Size(max = 60) String productCode,
            @NotNull GuaranteeType guaranteeType,
            @NotBlank @Size(max = 250) String applicantName,
            @Size(max = 80) String applicantRegistrationNumber,
            UUID beneficiaryInstitutionId,
            @NotBlank @Size(max = 250) String beneficiaryName,
            @Size(max = 80) String beneficiaryRegistrationNumber,
            @Size(max = 200) String beneficiaryContactName,
            @Email @Size(max = 254) String beneficiaryContactEmail,
            @NotNull UUID issuerInstitutionId,
            @Size(max = 60) String issuerBranchCode,
            @NotNull @DecimalMin(value = "0.01") @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
            @Size(max = 120) String contractReference,
            @Size(max = 300) String contractTitle,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal contractValue,
            @Size(max = 120) String tenderReference,
            @Size(max = 120) String procurementReference,
            @Size(max = 1000) String purpose,
            @NotNull LocalDate requestedEffectiveDate,
            @NotNull LocalDate requestedExpiryDate,
            @Size(max = 160) String externalReference,
            @Schema(description = "Configurable duplicate-prevention identifier for this submission")
            String idempotencyKey) {
    }

    @Schema(name = "UpdateApplicationRequest")
    public record UpdateApplicationRequest(
            @NotBlank @Size(max = 250) String applicantName,
            @NotBlank @Size(max = 250) String beneficiaryName,
            @Size(max = 200) String beneficiaryContactName,
            @Email @Size(max = 254) String beneficiaryContactEmail,
            @NotNull UUID issuerInstitutionId,
            @Size(max = 60) String issuerBranchCode,
            @NotNull @DecimalMin(value = "0.01") @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
            @Size(max = 120) String contractReference,
            @Size(max = 300) String contractTitle,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal contractValue,
            @Size(max = 120) String tenderReference,
            @Size(max = 120) String procurementReference,
            @Size(max = 1000) String purpose,
            @NotNull LocalDate requestedEffectiveDate,
            @NotNull LocalDate requestedExpiryDate,
            @Size(max = 20) String priority) {
    }

    @Schema(name = "TransitionApplicationRequest")
    public record TransitionApplicationRequest(
            @NotNull ApplicationStatus targetStatus,
            @Size(max = 1000) String reason,
            @Size(max = 160) String issuerDecisionReference,
            @Schema(description = "Required for approvals, rejections and information requests")
            String idempotencyKey) {
    }

    @Schema(name = "InformationRequestRequest")
    public record InformationRequestRequest(
            @NotBlank @Size(max = 200) String subject,
            @NotBlank @Size(max = 2000) String detail,
            @Schema(description = "Due date for the applicant response")
            LocalDate responseDueDate,
            @NotBlank String idempotencyKey) {
    }

    @Schema(name = "InformationResponseRequest")
    public record InformationResponseRequest(@NotBlank @Size(max = 4000) String response,
            @NotBlank String idempotencyKey) {
    }

    @Schema(name = "ValidationIssue")
    public record ValidationIssue(String field, String code, String message, boolean blocking) {
    }

    @Schema(name = "ValidationOutcome")
    public record ValidationOutcome(String ruleVersion, boolean valid, List<ValidationIssue> issues) {
    }

    @Schema(name = "ApplicationResponse")
    public record ApplicationResponse(
            UUID id,
            String reference,
            ApplicationStatus status,
            String applicantName,
            String applicantRegistrationNumber,
            String beneficiaryName,
            String beneficiaryRegistrationNumber,
            UUID beneficiaryInstitutionId,
            UUID issuerInstitutionId,
            String issuerBranchCode,
            String issuerName,
            String applicantInstitutionName,
            String productCode,
            String productVersionLabel,
            GuaranteeType guaranteeType,
            String guaranteeTypeName,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            String currency,
            String contractReference,
            String contractTitle,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal contractValue,
            String tenderReference,
            String procurementReference,
            String purpose,
            LocalDate requestedEffectiveDate,
            LocalDate requestedExpiryDate,
            String priority,
            String assignedUserId,
            Instant submittedAt,
            Instant decidedAt,
            String issuerDecisionReference,
            String decisionReason,
            Instant slaDueAt,
            String externalReference,
            String rowVersion,
            Instant createdAt,
            Instant updatedAt,
            ValidationOutcome validation) {
    }

    @Schema(name = "ApplicationSummary")
    public record ApplicationSummary(
            UUID id,
            String reference,
            ApplicationStatus status,
            String applicantName,
            String beneficiaryName,
            String issuerName,
            String guaranteeType,
            @JsonSerialize(using = ToStringSerializer.class) BigDecimal amount,
            String currency,
            String priority,
            Instant submittedAt,
            Instant slaDueAt,
            String rowVersion) {
    }
}