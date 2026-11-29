package et.nlt.ngelp.modules.institutions.domain;

/** Controlled onboarding / participation lifecycle (SRS 4.2). */
public enum InstitutionStatus {
    DRAFT,
    PENDING_VERIFICATION,
    VERIFIED,
    ACTIVE,
    SUSPENDED,
    TERMINATED
}