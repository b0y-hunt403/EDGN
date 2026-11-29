package et.nlt.ngelp.modules.applications.domain;

/** Controlled application lifecycle (SRS 4.4, 10.3). */
public enum ApplicationStatus {
    /** Applicant work-in-progress; not visible to the issuer. */
    DRAFT,
    /** Submitted to an eligible issuer and awaiting acknowledgement. */
    SUBMITTED,
    /** Issuer is performing its own review. */
    UNDER_REVIEW,
    /** Issuer requires further information; awaiting applicant response. */
    INFORMATION_REQUESTED,
    /** Returned by the checker to the maker for correction. */
    RETURNED,
    /** Maker recommendation accepted by the checker; awaiting approver decision. */
    RECOMMENDED,
    /** Issuer-authorised approval recorded. Does not by itself mean the guarantee was issued. */
    APPROVED,
    /** Issuer-authorised rejection recorded. */
    REJECTED,
    /** Withdrawn by the applicant before issuance. */
    WITHDRAWN,
    /** Issuer-confirmed issuance registered in the NGELP registry. */
    ISSUED,
    /** Application closed without issuance (terminal). */
    CLOSED
}