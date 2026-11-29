package et.nlt.ngelp.common.util;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * PostgreSQL sequence-backed reference ordinals. Sequences (not counts or UUID fragments) guarantee
 * that a public reference is never reused, even after record deletion or rollback.
 */
@Component
public class ReferenceSequences implements ReferenceGenerator.EntityReferenceSequences {

    private static final java.util.regex.Pattern SEQUENCE_NAME =
            java.util.regex.Pattern.compile("^[a-z_][a-z0-9_]{0,62}$");

    private final JdbcTemplate jdbcTemplate;

    public ReferenceSequences(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public long nextGuarantee() {
        return next("ngelp_seq_guarantee");
    }

    @Override
    public long nextApplication() {
        return next("ngelp_seq_application");
    }

    @Override
    public long nextClaim() {
        return next("ngelp_seq_claim");
    }

    @Override
    public long nextDocument() {
        return next("ngelp_seq_document");
    }

    @Override
    public long nextLifecycleRequest() {
        return next("ngelp_seq_lifecycle");
    }

    @Override
    public long nextApproval() {
        return next("ngelp_seq_approval");
    }

    @Override
    public long nextDispute() {
        return next("ngelp_seq_dispute");
    }

    /**
     * PostgreSQL does not accept a bind parameter for {@code nextval}; the sequence name is a
     * compile-time constant here, so it is safely inlined as a {@code regclass} literal.
     */
    private long next(String sequenceName) {
        if (!SEQUENCE_NAME.matcher(sequenceName).matches()) {
            throw new IllegalArgumentException("Illegal reference sequence name: " + sequenceName);
        }
        Long value = jdbcTemplate.queryForObject("select nextval('" + sequenceName + "'::regclass)", Long.class);
        if (value == null) {
            throw new IllegalStateException("Reference sequence " + sequenceName + " returned null");
        }
        return value;
    }
}