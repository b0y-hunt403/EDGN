package et.nlt.ngelp.modules.documents.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DocumentRepository extends JpaRepository<Document, UUID> {

    List<Document> findByObjectTypeAndObjectIdOrderByCreatedAtAsc(String objectType, String objectId);

    Optional<Document> findByReference(String reference);

    Optional<Document> findByChecksumAndObjectTypeAndObjectId(String checksum, String objectType, String objectId);
}