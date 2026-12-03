package et.nlt.ngelp.modules.claims.domain;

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