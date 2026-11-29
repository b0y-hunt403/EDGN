package et.nlt.ngelp.modules.audit;

import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.audit.AuditEventWriter.ActorKindHint;
import et.nlt.ngelp.modules.audit.domain.AuditEvent;

/**
 * Application-facing audit trail API (SRS 4.1, 4.17, 7.9, 9.6).
 *
 * <p>Every state-changing operation records actor/service identity, institution, authorization
 * outcome, timestamp, applicable rule version, correlation reference and result. Entries are chained
 * with SHA-256 digests so removal or modification of any row is detectable, and the backing table
 * rejects {@code UPDATE}/{@code DELETE} at database level.
 */
@Service
public class AuditService {

    private final AuditEventWriter writer;

    public AuditService(AuditEventWriter writer) {
        this.writer = writer;
    }

    public AuditEvent record(String action, String objectType, Object objectId, String objectReference,
            UUID institutionId, String ruleVersion, Outcome outcome) {
        return append(action, objectType, objectId, objectReference, null, institutionId, ruleVersion, outcome, null,
                null, null, ActorKindHint.USER);
    }

    public AuditEvent record(String action, String objectType, Object objectId, String objectReference,
            String objectVersion, UUID institutionId, String ruleVersion, Outcome outcome, String beforeReference,
            String afterReference) {
        return append(action, objectType, objectId, objectReference, objectVersion, institutionId, ruleVersion,
                outcome, beforeReference, afterReference, null, ActorKindHint.USER);
    }

    public AuditEvent recordSystem(String action, String objectType, Object objectId, String objectReference,
            UUID institutionId, String ruleVersion, Outcome outcome, String afterReference) {
        return append(action, objectType, objectId, objectReference, null, institutionId, ruleVersion, outcome, null,
                afterReference, null, ActorKindHint.SCHEDULED_JOB);
    }

    public AuditEvent recordService(String action, String objectType, Object objectId, String objectReference,
            UUID institutionId, String ruleVersion, Outcome outcome, String afterReference) {
        return append(action, objectType, objectId, objectReference, null, institutionId, ruleVersion, outcome, null,
                afterReference, null, ActorKindHint.SERVICE);
    }

    public AuditEvent recordExternal(String action, String objectType, Object objectId, String objectReference,
            UUID institutionId, String ruleVersion, Outcome outcome, String afterReference) {
        return append(action, objectType, objectId, objectReference, null, institutionId, ruleVersion, outcome, null,
                afterReference, null, ActorKindHint.EXTERNAL_SYSTEM);
    }

    public AuditEvent recordPublic(String action, String objectType, Object objectId, UUID institutionId,
            Outcome outcome) {
        return append(action, objectType, objectId, null, null, institutionId, null, outcome, null, null, null,
                ActorKindHint.PUBLIC);
    }

    /** Records a refused or denied operation (SRS 4.1: failed access attempts must be recorded). */
    public void recordDenied(String action, String objectType, Object objectId, String reasonCode) {
        UUID institutionId = null;
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated()) {
            try {
                AuthenticatedActor actor = ActorResolver.from(authentication);
                institutionId = actor.institutionId();
            } catch (RuntimeException ignored) {
                // unauthenticated denial; recorded without an institution binding
            }
        }
        append(action, objectType, objectId, null, null, institutionId, null, Outcome.DENIED, null, null, reasonCode,
                ActorKindHint.USER);
    }

    /** Returns the sequence position of the first broken hash link, or 0 when the chain is intact. */
    public long verifyIntegrity() {
        return writer.verifyChain();
    }

    private AuditEvent append(String action, String objectType, Object objectId, String objectReference,
            String objectVersion, UUID institutionId, String ruleVersion, Outcome outcome, String beforeReference,
            String afterReference, String reasonCode, ActorKindHint actorKind) {
        AuditEvent event = new AuditEvent();
        event.setAction(action);
        event.setObjectType(objectType);
        event.setObjectId(objectId == null ? null : String.valueOf(objectId));
        event.setObjectReference(objectReference);
        event.setObjectVersion(objectVersion);
        // The institution recorded on the audit entry is the institution that OWNS the affected
        // record, so institutional evidence packages remain retrievable after membership changes.
        event.setInstitutionId(institutionId);
        event.setRuleVersion(ruleVersion);
        event.setOutcome(outcome.name());
        event.setReasonCode(reasonCode);
        event.setBeforeReference(beforeReference);
        event.setAfterReference(afterReference);
        return writer.append(event, actorKind);
    }

    /** Audit outcome vocabulary. */
    public enum Outcome {
        SUCCESS, FAILURE, DENIED, PENDING
    }
}