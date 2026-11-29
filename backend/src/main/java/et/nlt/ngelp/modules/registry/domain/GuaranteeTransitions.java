package et.nlt.ngelp.modules.registry.domain;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import et.nlt.ngelp.common.error.NgelpException;

/**
 * Guarantee status machine. Transitions are explicit and centrally reviewable; every state change
 * requires an authorized issuer or platform action with audit evidence (SRS 4.17, 10.5, 10.7).
 */
public final class GuaranteeTransitions {

    private static final Map<GuaranteeStatus, Set<GuaranteeStatus>> ALLOWED = Map.ofEntries(
            // An instrument issued today can still be amended, extended, claimed or released before its
            // effective date, so those transitions are permitted directly from ISSUED.
            Map.entry(GuaranteeStatus.ISSUED, EnumSet.of(GuaranteeStatus.ACTIVE, GuaranteeStatus.AMENDED,
                    GuaranteeStatus.EXTENDED, GuaranteeStatus.UNDER_CLAIM, GuaranteeStatus.RELEASE_REQUESTED,
                    GuaranteeStatus.EXPIRED, GuaranteeStatus.DISCHARGED, GuaranteeStatus.CANCELLED,
                    GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.ACTIVE, EnumSet.of(GuaranteeStatus.AMENDED, GuaranteeStatus.EXTENDED,
                    GuaranteeStatus.UNDER_CLAIM, GuaranteeStatus.RELEASE_REQUESTED, GuaranteeStatus.EXPIRED,
                    GuaranteeStatus.DISCHARGED, GuaranteeStatus.CANCELLED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.AMENDED, EnumSet.of(GuaranteeStatus.ACTIVE, GuaranteeStatus.UNDER_CLAIM,
                    GuaranteeStatus.EXPIRED, GuaranteeStatus.DISCHARGED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.EXTENDED, EnumSet.of(GuaranteeStatus.ACTIVE, GuaranteeStatus.UNDER_CLAIM,
                    GuaranteeStatus.EXPIRED, GuaranteeStatus.DISCHARGED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.UNDER_CLAIM, EnumSet.of(GuaranteeStatus.CLAIMED, GuaranteeStatus.PARTIALLY_SETTLED,
                    GuaranteeStatus.ACTIVE, GuaranteeStatus.EXPIRED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.CLAIMED, EnumSet.of(GuaranteeStatus.PARTIALLY_SETTLED, GuaranteeStatus.ACTIVE,
                    GuaranteeStatus.DISCHARGED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.PARTIALLY_SETTLED, EnumSet.of(GuaranteeStatus.ACTIVE, GuaranteeStatus.CLAIMED,
                    GuaranteeStatus.DISCHARGED, GuaranteeStatus.EXPIRED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.RELEASE_REQUESTED, EnumSet.of(GuaranteeStatus.RELEASED, GuaranteeStatus.ACTIVE,
                    GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.RELEASED, EnumSet.of(GuaranteeStatus.DISCHARGED, GuaranteeStatus.CLOSED)),
            Map.entry(GuaranteeStatus.EXPIRED, EnumSet.of(GuaranteeStatus.DISCHARGED, GuaranteeStatus.CLAIMED,
                    GuaranteeStatus.ACTIVE, GuaranteeStatus.CLOSED, GuaranteeStatus.QUARANTINED)),
            Map.entry(GuaranteeStatus.DISCHARGED, EnumSet.of(GuaranteeStatus.CLOSED)),
            Map.entry(GuaranteeStatus.CANCELLED, EnumSet.of(GuaranteeStatus.CLOSED)),
            Map.entry(GuaranteeStatus.QUARANTINED, EnumSet.of(GuaranteeStatus.ACTIVE, GuaranteeStatus.AMENDED,
                    GuaranteeStatus.EXTENDED, GuaranteeStatus.CLOSED)),
            Map.entry(GuaranteeStatus.CLOSED, EnumSet.noneOf(GuaranteeStatus.class)));

    private GuaranteeTransitions() {
    }

    public static boolean isAllowed(GuaranteeStatus from, GuaranteeStatus to) {
        return ALLOWED.getOrDefault(from, Set.of()).contains(to);
    }

    public static void assertAllowed(GuaranteeStatus from, GuaranteeStatus to) {
        if (!isAllowed(from, to)) {
            throw NgelpException.invalidTransition("Guarantee cannot move from " + from + " to " + to);
        }
    }

    public static boolean isTerminal(GuaranteeStatus status) {
        return ALLOWED.getOrDefault(status, Set.of()).isEmpty();
    }

    /** True when the instrument has passed its calendar expiry date. */
    public static boolean isExpired(GuaranteeStatus status) {
        return status == GuaranteeStatus.EXPIRED || status == GuaranteeStatus.DISCHARGED
                || status == GuaranteeStatus.CLOSED || status == GuaranteeStatus.CANCELLED;
    }
}