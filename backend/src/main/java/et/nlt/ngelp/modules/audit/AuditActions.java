package et.nlt.ngelp.modules.audit;

/** Stable audit action names. Part of the evidence vocabulary used by institutional audits. */
public final class AuditActions {

    public static final String INSTITUTION_REGISTERED = "INSTITUTION_REGISTERED";
    public static final String INSTITUTION_UPDATED = "INSTITUTION_UPDATED";
    public static final String INSTITUTION_STATUS_CHANGED = "INSTITUTION_STATUS_CHANGED";
    public static final String INSTITUTION_PRODUCT_ACTIVATED = "INSTITUTION_PRODUCT_ACTIVATED";
    public static final String INSTITUTION_ADMIN_DELEGATED = "INSTITUTION_ADMIN_DELEGATED";

    public static final String USER_PROVISIONED = "USER_PROVISIONED";
    public static final String USER_SUSPENDED = "USER_SUSPENDED";
    public static final String USER_REACTIVATED = "USER_REACTIVATED";
    public static final String USER_REVOKED = "USER_REVOKED";

    public static final String PRODUCT_VERSION_PUBLISHED = "PRODUCT_VERSION_PUBLISHED";

    public static final String APPLICATION_CREATED = "APPLICATION_CREATED";
    public static final String APPLICATION_UPDATED = "APPLICATION_UPDATED";
    public static final String APPLICATION_SUBMITTED = "APPLICATION_SUBMITTED";
    public static final String APPLICATION_WITHDRAWN = "APPLICATION_WITHDRAWN";
    public static final String APPLICATION_VALIDATED = "APPLICATION_VALIDATED";

    public static final String APPROVAL_TASK_CREATED = "APPROVAL_TASK_CREATED";
    public static final String APPROVAL_DECISION_RECORDED = "APPROVAL_DECISION_RECORDED";
    public static final String APPROVAL_REJECTED = "APPROVAL_REJECTED";
    public static final String APPROVAL_SEPARATION_OF_DUTIES_ENFORCED = "APPROVAL_SEPARATION_OF_DUTIES_ENFORCED";

    public static final String GUARANTEE_REGISTERED = "GUARANTEE_REGISTERED";
    public static final String GUARANTEE_ISSUED = "GUARANTEE_ISSUED";
    public static final String GUARANTEE_AMENDED = "GUARANTEE_AMENDED";
    public static final String GUARANTEE_EXTENDED = "GUARANTEE_EXTENDED";
    public static final String GUARANTUE_STATUS_CHANGED = "GUARANTEE_STATUS_CHANGED";
    public static final String GUARANTEE_RELEASED = "GUARANTEE_RELEASED";
    public static final String GUARANTEE_DISCHARGED = "GUARANTEE_DISCHARGED";
    public static final String GUARANTEE_QUARANTINED = "GUARANTEE_QUARANTINED";
    public static final String GUARANTEE_VERIFIED_PUBLIC = "GUARANTEE_VERIFIED_PUBLIC";

    public static final String LIFECYCLE_REQUESTED = "LIFECYCLE_REQUESTED";
    public static final String LIFECYCLE_DECIDED = "LIFECYCLE_DECIDED";

    public static final String CLAIM_SUBMITTED = "CLAIM_SUBMITTED";
    public static final String CLAIM_DECIDED = "CLAIM_DECIDED";
    public static final String CLAIM_PAYMENT_RECORDED = "CLAIM_PAYMENT_RECORDED";

    public static final String DISPUTE_OPENED = "DISPUTE_OPENED";
    public static final String DISPUTE_TRANSITIONED = "DISPUTE_TRANSITIONED";
    public static final String DISPUTE_DECIDED = "DISPUTE_DECIDED";
    public static final String DISPUTE_APPEALED = "DISPUTE_APPEALED";
    public static final String DISPUTE_CLOSED = "DISPUTE_CLOSED";

    public static final String ELIGIBILITY_CHECKED = "ELIGIBILITY_CHECKED";
    public static final String DEBARMENT_RECORD_SYNCHRONISED = "DEBARMENT_RECORD_SYNCHRONISED";
    public static final String DEBARMENT_OVERRIDE_REVIEWED = "DEBARMENT_OVERRIDE_REVIEWED";

    public static final String DOCUMENT_UPLOADED = "DOCUMENT_UPLOADED";
    public static final String DOCUMENT_DOWNLOADED = "DOCUMENT_DOWNLOADED";

    public static final String AUDIT_SEARCHED = "AUDIT_SEARCHED";
    public static final String AUDIT_EXPORTED = "AUDIT_EXPORTED";
    public static final String REPORT_EXPORTED = "REPORT_EXPORTED";

    public static final String ACCESS_DENIED = "ACCESS_DENIED";
    public static final String IDEMPOTENT_REPLAY = "IDEMPOTENT_REPLAY";
    public static final String INTEGRATION_OUTCOME_UNKNOWN = "INTEGRATION_OUTCOME_UNKNOWN";
    public static final String RECONCILIATION_EXCEPTION = "RECONCILIATION_EXCEPTION";

    private AuditActions() {
    }
}