package et.nlt.ngelp.modules.disputes.domain;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import et.nlt.ngelp.common.error.NgelpException;

/** Configurable dispute workflow transitions (SRS 4.20, 12.7.1). */
public final class DisputeTransitions {

    private static final Map<DisputeStatus, Set<DisputeStatus>> ALLOWED = Map.ofEntries(
            Map.entry(DisputeStatus.SUBMITTED,
                    EnumSet.of(DisputeStatus.ACKNOWLEDGED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.ACKNOWLEDGED,
                    EnumSet.of(DisputeStatus.UNDER_REVIEW, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.UNDER_REVIEW, EnumSet.of(DisputeStatus.INFORMATION_REQUESTED,
                    DisputeStatus.RESPONSE_SUBMITTED, DisputeStatus.INVESTIGATION, DisputeStatus.MEDIATION,
                    DisputeStatus.DECISION_PENDING, DisputeStatus.REJECTED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.INFORMATION_REQUESTED, EnumSet.of(DisputeStatus.RESPONSE_SUBMITTED,
                    DisputeStatus.UNDER_REVIEW, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.RESPONSE_SUBMITTED, EnumSet.of(DisputeStatus.UNDER_REVIEW,
                    DisputeStatus.INVESTIGATION, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.INVESTIGATION, EnumSet.of(DisputeStatus.MEDIATION,
                    DisputeStatus.DECISION_PENDING, DisputeStatus.RESOLVED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.MEDIATION, EnumSet.of(DisputeStatus.DECISION_PENDING,
                    DisputeStatus.RESOLVED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.DECISION_PENDING, EnumSet.of(DisputeStatus.RESOLVED,
                    DisputeStatus.REJECTED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.RESOLVED, EnumSet.of(DisputeStatus.APPEALED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.REJECTED, EnumSet.of(DisputeStatus.APPEALED, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.APPEALED, EnumSet.of(DisputeStatus.FINAL_DECISION, DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.FINAL_DECISION, EnumSet.of(DisputeStatus.CLOSED)),
            Map.entry(DisputeStatus.CLOSED, EnumSet.noneOf(DisputeStatus.class)));

    private DisputeTransitions() {
    }

    public static boolean isAllowed(DisputeStatus from, DisputeStatus to) {
        return ALLOWED.getOrDefault(from, Set.of()).contains(to);
    }

    public static void assertAllowed(DisputeStatus from, DisputeStatus to) {
        if (!isAllowed(from, to)) {
            throw NgelpException.invalidTransition("Dispute cannot move from " + from + " to " + to);
        }
    }

    public static boolean isTerminal(DisputeStatus status) {
        return ALLOWED.getOrDefault(status, Set.of()).isEmpty();
    }
}