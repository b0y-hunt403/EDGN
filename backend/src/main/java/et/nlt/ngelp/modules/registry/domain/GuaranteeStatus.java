package et.nlt.ngelp.modules.registry.domain;

/**
 * Guarantee lifecycle status (SRS 4.6, 4.10, 7.2). Instrument expiry, demand status, release evidence
 * and legally confirmed discharge are recorded separately; expiry alone never discharges an
 * obligation.
 */
public enum GuaranteeStatus {
    /** Issuer confirmed issuance; instrument exists. */
    ISSUED,
    ACTIVE,
    AMENDED,
    EXTENDED,
    UNDER_CLAIM,
    CLAIMED,
    PARTIALLY_SETTLED,
    /** Beneficiary release request received; awaiting issuer confirmation. */
    RELEASE_REQUESTED,
    RELEASED,
    /** Calendar expiry date reached; unresolved demands may still exist. */
    EXPIRED,
    /** Issuer-confirmed discharge. */
    DISCHARGED,
    CANCELLED,
    /** Suspected duplicate/fraud; flagged for review, never auto-invalidated. */
    QUARANTINED,
    CLOSED
}