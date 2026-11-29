package et.nlt.ngelp.modules.claims.domain;

/** Demand lifecycle (SRS 4.9). Receipt, review, decision and settlement states stay distinct. */
public enum ClaimStatus {
    SUBMITTED,
    ACKNOWLEDGED,
    UNDER_REVIEW,
    INFORMATION_REQUESTED,
    APPROVED,
    PARTIALLY_APPROVED,
    REJECTED,
    PAYMENT_PENDING,
    PARTIALLY_SETTLED,
    SETTLED,
    WITHDRAWN,
    EXCEPTION
}