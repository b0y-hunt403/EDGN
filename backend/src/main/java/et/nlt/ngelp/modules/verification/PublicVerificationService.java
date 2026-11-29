package et.nlt.ngelp.modules.verification;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.registry.api.RegistryApi.PublicVerificationResponse;
import et.nlt.ngelp.modules.registry.domain.Guarantee;
import et.nlt.ngelp.modules.registry.domain.GuaranteeStatus;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionRepository;

/**
 * Privacy-safe public guarantee verification (SRS 4.7, 7.5).
 *
 * <p>Answers contain only approved disclosure: registry reference, lifecycle status, guarantee type,
 * issuer, parties, validity dates and signature verification state. Amounts are returned only when
 * the instrument is configured for public disclosure. Confidential banking, customer and unrelated
 * transaction information is never exposed, and a technical delivery is never presented as legal
 * acceptance.
 */
@Service
public class PublicVerificationService {

    private final GuaranteeLookup guaranteeLookup;
    private final InstitutionRepository institutionRepository;
    private final AuditService auditService;

    public PublicVerificationService(GuaranteeLookup guaranteeLookup, InstitutionRepository institutionRepository,
            AuditService auditService) {
        this.guaranteeLookup = guaranteeLookup;
        this.institutionRepository = institutionRepository;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public PublicVerificationResponse verify(String reference) {
        String normalised = reference == null ? "" : reference.trim();
        if (normalised.isEmpty()) {
            return notFound(reference);
        }
        Guarantee guarantee = guaranteeLookup.findByReferenceOrVerificationCode(normalised.toUpperCase(Locale.ROOT));
        if (guarantee == null) {
            auditService.recordPublic(AuditActions.GUARANTEE_VERIFIED_PUBLIC, "GUARANTEE", null, null,
                    Outcome.FAILURE);
            return notFound(normalised);
        }
        auditService.recordPublic(AuditActions.GUARANTEE_VERIFIED_PUBLIC, "GUARANTEE", guarantee.getId(),
                guarantee.getInstitutionId(), Outcome.SUCCESS);

        String amount = guarantee.isPublicAmountVisible()
                ? guarantee.getAmount().toPlainString() + " " + guarantee.getCurrency()
                : null;

        return new PublicVerificationResponse(true, guarantee.getReference(), publicStatus(guarantee),
                guarantee.getRegistryState().name(), guarantee.getGuaranteeType().getDisplayName(),
                institutionName(guarantee.getInstitutionId()), guarantee.getApplicantName(),
                guarantee.getBeneficiaryName(), guarantee.getCurrency(), amount, guarantee.getIssueDate(),
                guarantee.getExpiryDate(), guarantee.getSignatureStatus(),
                "VALIDATED".equalsIgnoreCase(guarantee.getSignatureStatus()),
                "Technical delivery only. This verification does not constitute legal acceptance of the "
                        + "instrument terms by the beneficiary.",
                Instant.now());
    }

    private String institutionName(UUID institutionId) {
        Institution institution = institutionRepository.findById(institutionId).orElse(null);
        return institution == null ? "Not disclosed" : institution.getLegalName();
    }

    /**
     * SRS 4.7 disclosure vocabulary: Valid, Expired, Cancelled, Amended, Released, Claimed, Under
     * Review.
     */
    static String publicStatus(Guarantee guarantee) {
        return switch (guarantee.getStatus()) {
            case ISSUED, ACTIVE, EXTENDED -> "Valid";
            case AMENDED -> "Amended";
            case UNDER_CLAIM, CLAIMED, PARTIALLY_SETTLED -> "Claimed";
            case RELEASE_REQUESTED -> "Under Review";
            case RELEASED -> "Released";
            case EXPIRED -> "Expired";
            case DISCHARGED, CLOSED -> "Discharged";
            case CANCELLED -> "Cancelled";
            case QUARANTINED -> "Under Review";
        };
    }

    private PublicVerificationResponse notFound(String reference) {
        return new PublicVerificationResponse(false, reference, "Not Found", null, null, null, null, null, null, null,
                null, null, null, false,
                "No guarantee is registered against this reference. Check the reference and try again.",
                Instant.now());
    }
}