package et.nlt.ngelp.common.util;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

import org.springframework.stereotype.Component;

/**
 * Generates human-readable, non-reusable public references (SRS 7.2: non-reusable national registry
 * reference). The numeric component comes from a dedicated PostgreSQL sequence so concurrent
 * issuance can never collide; the identifier is therefore globally unique and never reused even if
 * the record is later superseded or cancelled.
 */
@Component
public class ReferenceGenerator {

    private static final DateTimeFormatter YEAR = DateTimeFormatter.ofPattern("yyyy").withZone(ZoneOffset.UTC);

    private final EntityReferenceSequences sequences;

    public ReferenceGenerator(EntityReferenceSequences sequences) {
        this.sequences = sequences;
    }

    public String guaranteeReference() {
        return format("GT", sequences.nextGuarantee(), 6);
    }

    public String applicationReference() {
        return format("APP", sequences.nextApplication(), 6);
    }

    public String claimReference() {
        return format("CLM", sequences.nextClaim(), 6);
    }

    public String documentReference() {
        return format("DOC", sequences.nextDocument(), 6);
    }

    public String lifecycleRequestReference() {
        return format("LCR", sequences.nextLifecycleRequest(), 6);
    }

    public String approvalReference() {
        return format("APR", sequences.nextApproval(), 6);
    }

    /** SRS 4.20 example format: {@code DR-2027-000123}. */
    public String disputeReference() {
        int year = Integer.parseInt(YEAR.format(Instant.now()));
        return "%s-%d-%06d".formatted("DR", year, sequences.nextDispute());
    }

    /** Short, opaque, non-sequential public verification reference. */
    public String newVerificationCode() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase(Locale.ROOT);
    }

    private String format(String kind, long ordinal, int width) {
        return String.format(Locale.ROOT, "NGE-%s-%s-%0" + width + "d", kind, YEAR.format(Instant.now()), ordinal);
    }

    /**
     * Sequence access shim, so that the generator never touches persistence directly.
     */
    public interface EntityReferenceSequences {

        long nextGuarantee();

        long nextApplication();

        long nextClaim();

        long nextDocument();

        long nextLifecycleRequest();

        long nextApproval();

        long nextDispute();
    }
}