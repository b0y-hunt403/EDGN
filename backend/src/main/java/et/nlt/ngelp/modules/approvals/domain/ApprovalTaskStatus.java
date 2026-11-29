package et.nlt.ngelp.modules.approvals.domain;

/** Task lifecycle. Terminal states cannot transition further. */
public enum ApprovalTaskStatus {
    PENDING, IN_PROGRESS, APPROVED, REJECTED, RETURNED, CANCELLED
}