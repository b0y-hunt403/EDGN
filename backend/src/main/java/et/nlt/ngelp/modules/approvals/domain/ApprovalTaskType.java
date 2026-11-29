package et.nlt.ngelp.modules.approvals.domain;

/** Controlled actions that require maker-checker-approver authorization. */
public enum ApprovalTaskType {
    APPLICATION_REVIEW,
    GUARANTEE_ISSUANCE,
    GUARANTEE_AMENDMENT,
    GUARANTEE_EXTENSION,
    GUARANTEE_RELEASE,
    CLAIM_DECISION,
    DISPUTE_DECISION,
    PRODUCT_VERSION_PUBLICATION,
    INSTITUTION_ONBOARDING,
    INSTITUTION_PRODUCT_ACTIVATION,
    ADMIN_CONFIGURATION
}