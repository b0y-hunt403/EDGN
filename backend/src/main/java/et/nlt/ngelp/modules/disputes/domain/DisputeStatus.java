package et.nlt.ngelp.modules.disputes.domain;

/**
 * Dispute case state machine (SRS 4.20). A dispute never changes the underlying guarantee, claim,
 * payment or settlement record; any resulting change must pass through the applicable authorized
 * lifecycle workflow.
 */
public enum DisputeStatus {
    SUBMITTED,
    ACKNOWLEDGED,
    UNDER_REVIEW,
    INFORMATION_REQUESTED,
    RESPONSE_SUBMITTED,
    INVESTIGATION,
    MEDIATION,
    DECISION_PENDING,
    RESOLVED,
    REJECTED,
    APPEALED,
    FINAL_DECISION,
    CLOSED
}