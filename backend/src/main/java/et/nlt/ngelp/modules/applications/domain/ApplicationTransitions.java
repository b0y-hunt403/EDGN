package et.nlt.ngelp.modules.applications.domain;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;

/**
 * Explicit application state machine (SRS 4.17: reject invalid transitions; 10.3: never represent a
 * routed or acknowledged application as an issued guarantee).
 *
 * <p>Transitions are declared here rather than scattered across services so that the approved set is
 * reviewable in one place.
 */
public final class ApplicationTransitions {

    private static final Map<ApplicationStatus, Set<ApplicationStatus>> ALLOWED = Map.ofEntries(
            Map.entry(ApplicationStatus.DRAFT, EnumSet.of(ApplicationStatus.SUBMITTED, ApplicationStatus.WITHDRAWN,
                    ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.SUBMITTED, EnumSet.of(ApplicationStatus.UNDER_REVIEW, ApplicationStatus.REJECTED,
                    ApplicationStatus.WITHDRAWN, ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.UNDER_REVIEW, EnumSet.of(ApplicationStatus.INFORMATION_REQUESTED,
                    ApplicationStatus.RETURNED, ApplicationStatus.RECOMMENDED, ApplicationStatus.REJECTED,
                    ApplicationStatus.WITHDRAWN, ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.INFORMATION_REQUESTED, EnumSet.of(ApplicationStatus.UNDER_REVIEW,
                    ApplicationStatus.WITHDRAWN, ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.RETURNED, EnumSet.of(ApplicationStatus.DRAFT, ApplicationStatus.WITHDRAWN,
                    ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.RECOMMENDED, EnumSet.of(ApplicationStatus.APPROVED, ApplicationStatus.REJECTED,
                    ApplicationStatus.RETURNED, ApplicationStatus.WITHDRAWN, ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.APPROVED, EnumSet.of(ApplicationStatus.ISSUED, ApplicationStatus.CLOSED)),
            Map.entry(ApplicationStatus.REJECTED, EnumSet.noneOf(ApplicationStatus.class)),
            Map.entry(ApplicationStatus.WITHDRAWN, EnumSet.noneOf(ApplicationStatus.class)),
            Map.entry(ApplicationStatus.ISSUED, EnumSet.noneOf(ApplicationStatus.class)),
            Map.entry(ApplicationStatus.CLOSED, EnumSet.noneOf(ApplicationStatus.class)));

    private ApplicationTransitions() {
    }

    public static boolean isAllowed(ApplicationStatus from, ApplicationStatus to) {
        return ALLOWED.getOrDefault(from, Set.of()).contains(to);
    }

    public static Set<ApplicationStatus> targetsFrom(ApplicationStatus from) {
        return Set.copyOf(ALLOWED.getOrDefault(from, Set.of()));
    }

    public static void assertAllowed(ApplicationStatus from, ApplicationStatus to) {
        if (!isAllowed(from, to)) {
            throw new NgelpException(ErrorCode.INVALID_STATE_TRANSITION,
                    "Application cannot move from " + from + " to " + to);
        }
    }

    public static boolean isTerminal(ApplicationStatus status) {
        return targetsFrom(status).isEmpty();
    }
}