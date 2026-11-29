package et.nlt.ngelp.modules.institutions;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import et.nlt.ngelp.common.api.PageResponse;
import et.nlt.ngelp.common.api.AckResponse;
import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticationContext;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionContact;
import et.nlt.ngelp.modules.institutions.domain.InstitutionProductActivation;
import et.nlt.ngelp.modules.institutions.domain.InstitutionStatus;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Institutional registration and onboarding (SRS 4.2, WP-016). */
@RestController
@RequestMapping("/api/v1/institutions")
@Tag(name = "Institutions", description = "Institutional registration, onboarding and activation")
public class InstitutionController {

    private final InstitutionService institutionService;

    public InstitutionController(InstitutionService institutionService) {
        this.institutionService = institutionService;
    }

    @GetMapping
    @Operation(summary = "List institutions visible to the caller")
    public ResponseEntity<List<InstitutionResponse>> list(@RequestParam(required = false) InstitutionType type,
            @RequestParam(required = false) InstitutionStatus status) {
        return ResponseEntity.ok(institutionService.listVisible(type, status));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read one institution")
    public ResponseEntity<InstitutionResponse> get(@PathVariable UUID id) {
        return ResponseEntity.ok(institutionService.get(id));
    }

    @PostMapping
    @Operation(summary = "Register a new institution (self-service or operator assisted)")
    public ResponseEntity<InstitutionResponse> register(@Valid @RequestBody RegisterInstitutionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(institutionService.register(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update institution profile")
    public ResponseEntity<InstitutionResponse> update(@PathVariable UUID id,
            @Valid @RequestBody UpdateInstitutionRequest request) {
        return ResponseEntity.ok(institutionService.update(id, request));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Change onboarding / participation status")
    public ResponseEntity<AckResponse> changeStatus(@PathVariable UUID id,
            @Valid @RequestBody ChangeStatusRequest request) {
        return ResponseEntity.ok(
                institutionService.changeStatus(id, request.status(), request.reason()));
    }

    @GetMapping("/{id}/contacts")
    @Operation(summary = "List authorized institutional contacts")
    public ResponseEntity<List<ContactResponse>> contacts(@PathVariable UUID id) {
        return ResponseEntity.ok(institutionService.contacts(id));
    }

    @PostMapping("/{id}/contacts")
    @Operation(summary = "Add an authorized institutional contact")
    public ResponseEntity<ContactResponse> addContact(@PathVariable UUID id,
            @Valid @RequestBody CreateContactRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(institutionService.addContact(id, request));
    }

    @GetMapping("/{id}/products")
    @Operation(summary = "List guarantee products activated for this institution")
    public ResponseEntity<List<ProductActivationResponse>> products(@PathVariable UUID id) {
        return ResponseEntity.ok(institutionService.productActivations(id));
    }

    @PostMapping("/{id}/products")
    @Operation(summary = "Activate or withdraw a guarantee product for this institution")
    public ResponseEntity<ProductActivationResponse> activateProduct(@PathVariable UUID id,
            @Valid @RequestBody ActivateProductRequest request) {
        return ResponseEntity.ok(institutionService.activateProduct(id, request));
    }

    public record RegisterInstitutionRequest(
            @NotBlank @Size(max = 40) String code,
            @NotBlank @Size(max = 250) String legalName,
            @Size(max = 250) String tradingName,
            @NotNull InstitutionType institutionType,
            @Size(max = 80) String registrationNumber,
            @Size(max = 120) String licenceReference,
            @Size(max = 3) String countryCode,
            @Size(max = 80) String region,
            @Size(max = 120) String city,
            @Size(max = 400) String address,
            @Email @Size(max = 254) String contactEmail,
            @Size(max = 40) String contactPhone) {
    }

    public record UpdateInstitutionRequest(
            @Size(max = 250) String tradingName,
            @Size(max = 80) String region,
            @Size(max = 120) String city,
            @Size(max = 400) String address,
            @Email @Size(max = 254) String contactEmail,
            @Size(max = 40) String contactPhone,
            @Size(max = 1000) String dataSharingScope) {
    }

    public record ChangeStatusRequest(@NotNull InstitutionStatus status, @NotBlank @Size(max = 400) String reason) {
    }

    public record CreateContactRequest(@NotBlank @Size(max = 200) String fullName, @Size(max = 120) String position,
            @NotBlank @Email @Size(max = 254) String email, @Size(max = 40) String phone,
            InstitutionContact.ContactRole contactRole, Boolean authorizedSignatory) {
    }

    public record ActivateProductRequest(@NotNull UUID productId, @NotNull boolean eligible, @NotNull boolean active,
            @NotBlank @Size(max = 500) String decisionReason, @Size(max = 250) String evidenceReference) {
    }

    public record InstitutionResponse(UUID id, String code, String legalName, String tradingName,
            InstitutionType institutionType, InstitutionStatus status, String registrationNumber,
            String licenceReference, String countryCode, String region, String city, String contactEmail,
            String contactPhone, String integrationStatus, String dataSharingScope, Instant activatedAt,
            String statusReason, Instant createdAt) {

        static InstitutionResponse from(Institution institution) {
            return new InstitutionResponse(institution.getId(), institution.getCode(), institution.getLegalName(),
                    institution.getTradingName(), institution.getInstitutionType(), institution.getStatus(),
                    institution.getRegistrationNumber(), institution.getLicenceReference(), institution.getCountryCode(),
                    institution.getRegion(), institution.getCity(), institution.getContactEmail(),
                    institution.getContactPhone(), institution.getIntegrationStatus(), institution.getDataSharingScope(),
                    institution.getActivatedAt(), institution.getStatusReason(), institution.getCreatedAt());
        }
    }

    public record ContactResponse(UUID id, UUID institutionId, String fullName, String position, String email,
            String phone, InstitutionContact.ContactRole contactRole, boolean authorizedSignatory, boolean active) {

        static ContactResponse from(InstitutionContact contact) {
            return new ContactResponse(contact.getId(), contact.getInstitutionId(), contact.getFullName(),
                    contact.getPosition(), contact.getEmail(), contact.getPhone(), contact.getContactRole(),
                    contact.isAuthorizedSignatory(), contact.isActive());
        }
    }

    public record ProductActivationResponse(UUID id, UUID productId, UUID productVersionId, boolean eligible,
            boolean active, String approvedBy, Instant approvedAt, String decisionReason,
            String evidenceReference) {

        static ProductActivationResponse from(InstitutionProductActivation activation) {
            return new ProductActivationResponse(activation.getId(), activation.getProductId(),
                    activation.getProductVersionId(), activation.isEligible(), activation.isActive(),
                    activation.getApprovedBy(), activation.getApprovedAt(), activation.getDecisionReason(),
                    activation.getEvidenceReference());
        }
    }
}