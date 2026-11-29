package et.nlt.ngelp.modules.audit;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import et.nlt.ngelp.common.security.ActorResolver;
import et.nlt.ngelp.modules.audit.domain.CaseEvent;
import et.nlt.ngelp.modules.audit.domain.CaseEventRepository;

/**
 * Case timeline writer. Timeline entries are a projection of real state changes and are always
 * written in the same transaction as the change itself, so a timeline entry can never claim an
 * outcome that was not persisted.
 */
@Service
public class CaseTimelineService {

    private final CaseEventRepository repository;

    public CaseTimelineService(CaseEventRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public CaseEvent record(String objectType, String objectId, String objectReference, UUID institutionId,
            String eventType, String title, String description, String fromStatus, String toStatus, String tone) {
        CaseEvent event = new CaseEvent();
        event.setObjectType(objectType);
        event.setObjectId(objectId);
        event.setObjectReference(objectReference);
        event.setInstitutionId(institutionId);
        event.setEventType(eventType);
        event.setTitle(title);
        event.setDescription(description);
        event.setFromStatus(fromStatus);
        event.setToStatus(toStatus);
        event.setTone(tone);
        event.setOccurredAt(Instant.now());
        try {
            var actor = ActorResolver.from(org.springframework.security.core.context.SecurityContextHolder
                    .getContext().getAuthentication());
            event.setActorId(actor.subject());
            event.setActorLabel(actor.email() != null ? actor.email() : actor.subject());
        } catch (RuntimeException ignored) {
            event.setActorId("system");
            event.setActorLabel("System");
        }
        return repository.save(event);
    }

    @Transactional(readOnly = true)
    public List<CaseEvent> timeline(String objectType, String objectId) {
        return repository.findByObjectTypeAndObjectIdOrderByOccurredAtAsc(objectType, objectId);
    }

    @Transactional(readOnly = true)
    public List<CaseEvent> timelineByReference(String objectType, String objectReference) {
        return repository.findByObjectTypeAndObjectReferenceOrderByOccurredAtAsc(objectType, objectReference);
    }
}