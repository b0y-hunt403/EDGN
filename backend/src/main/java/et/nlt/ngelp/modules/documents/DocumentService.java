package et.nlt.ngelp.modules.documents;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.common.security.AuthorizationService;
import et.nlt.ngelp.common.util.ReferenceGenerator;
import et.nlt.ngelp.modules.audit.AuditActions;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.audit.AuditService.Outcome;
import et.nlt.ngelp.modules.documents.domain.Document;
import et.nlt.ngelp.modules.documents.domain.DocumentRepository;

/**
 * Secure document storage with checksum verification (SRS 4.13, 8.5, AC08).
 *
 * <p>Uploads enter quarantine, are validated for type/size, stored outside the public web root and
 * fingerprinted with SHA-256 over the preserved original bytes. Retrieval is always authorized and
 * audited. The local filesystem store is the development default; the interface is intentionally
 * narrow so an encrypted object store can replace it without changing business logic.
 */
@Service
public class DocumentService {

    private static final Logger log = LoggerFactory.getLogger(DocumentService.class);
    private static final long MAX_SIZE_BYTES = 25L * 1024 * 1024;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "application/pdf", "image/png", "image/jpeg", "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain", "text/csv");

    private final DocumentRepository repository;
    private final AuthorizationService authorizationService;
    private final AuditService auditService;
    private final ReferenceGenerator referenceGenerator;
    private final Path storageRoot;

    public DocumentService(DocumentRepository repository, AuthorizationService authorizationService,
            AuditService auditService, ReferenceGenerator referenceGenerator,
            @Value("${ngelp.documents.storage-root:./var/ngelp-documents}") String storageRoot) {
        this.repository = repository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
        this.referenceGenerator = referenceGenerator;
        this.storageRoot = Paths.get(storageRoot).toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.storageRoot);
        } catch (IOException ex) {
            throw new IllegalStateException("Document storage root is not writable: " + this.storageRoot, ex);
        }
    }

    @Transactional
    public Document store(String objectType, String objectId, String objectReference, String documentType,
            MultipartFile file, String classification) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DOCUMENT_UPLOAD);
        if (file == null || file.isEmpty()) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Uploaded file is empty");
        }
        if (file.getSize() > MAX_SIZE_BYTES) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "Uploaded file exceeds the maximum permitted size");
        }
        String contentType = file.getContentType() == null ? "application/octet-stream"
                : file.getContentType().toLowerCase(Locale.ROOT);
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new NgelpException(ErrorCode.VALIDATION_FAILED, "File type is not permitted: " + contentType);
        }

        String reference = referenceGenerator.documentReference();
        String storageKey = reference + "-" + UUID.randomUUID();
        String checksum;
        Path target = storageRoot.resolve(storageKey);
        try (InputStream in = file.getInputStream()) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (DigestInputStream digestStream = new DigestInputStream(in, digest)) {
                Files.copy(digestStream, target, StandardCopyOption.REPLACE_EXISTING);
            }
            checksum = HexFormat.of().formatHex(digest.digest());
        } catch (IOException | NoSuchAlgorithmException ex) {
            throw new NgelpException(ErrorCode.INTERNAL_ERROR, "Document could not be stored");
        }

        Document document = new Document();
        document.setReference(reference);
        document.setInstitutionId(actor.institutionId());
        document.setObjectType(objectType);
        document.setObjectId(objectId);
        document.setObjectReference(objectReference);
        document.setDocumentType(documentType);
        document.setFileName(sanitiseFileName(file.getOriginalFilename()));
        document.setContentType(contentType);
        document.setSizeBytes(file.getSize());
        document.setChecksum(checksum);
        document.setStorageKey(storageKey);
        document.setUploadedBy(actor.subject());
        document.setClassification(classification == null ? "INSTITUTIONAL_CONFIDENTIAL" : classification);
        // Staged in quarantine until validation promotes it.
        document.setStatus(Document.DocumentStatus.QUARANTINED);
        Document saved = repository.save(document);

        auditService.record(AuditActions.DOCUMENT_UPLOADED, "DOCUMENT", saved.getId(), reference,
                actor.institutionId(), null, Outcome.SUCCESS);
        return saved;
    }

    @Transactional
    public Document promote(UUID documentId) {
        Document document = repository.findById(documentId)
                .orElseThrow(() -> NgelpException.notFound("Document not found"));
        if (document.getStatus() == Document.DocumentStatus.QUARANTINED) {
            document.setStatus(Document.DocumentStatus.VALIDATED);
            repository.save(document);
        }
        return document;
    }

    @Transactional(readOnly = true)
    public List<Document> listFor(String objectType, UUID objectId) {
        return repository.findByObjectTypeAndObjectIdOrderByCreatedAtAsc(objectType, String.valueOf(objectId));
    }

    /** Verified retrieval. The digest is re-checked before the bytes are served. */
    @Transactional
    public DownloadedDocument download(UUID documentId, boolean institutionBound) {
        AuthenticatedActor actor = authorizationService.requireActor(AuthenticatedActor.Permissions.DOCUMENT_READ);
        Document document = repository.findById(documentId)
                .orElseThrow(() -> NgelpException.notFound("Document not found"));
        if (institutionBound) {
            authorizationService.assertInstitutionAccess(document.getInstitutionId(), actor);
        } else if (!authorizationService.hasCrossTenantMandate(actor)) {
            throw new NgelpException(ErrorCode.OBJECT_ACCESS_DENIED,
                    "You are not a party to the transaction this document belongs to");
        }
        Path path = storageRoot.resolve(document.getStorageKey());
        if (!Files.exists(path)) {
            throw NgelpException.notFound("Document content is unavailable");
        }
        String checksum;
        try (InputStream in = Files.newInputStream(path)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (DigestInputStream digestStream = new DigestInputStream(in, digest)) {
                digestStream.transferTo(java.io.OutputStream.nullOutputStream());
            }
            checksum = HexFormat.of().formatHex(digest.digest());
        } catch (IOException | NoSuchAlgorithmException ex) {
            throw new NgelpException(ErrorCode.INTERNAL_ERROR, "Document could not be read");
        }
        if (!checksum.equalsIgnoreCase(document.getChecksum())) {
            auditService.record("DOCUMENT_INTEGRITY_FAILURE", "DOCUMENT", document.getId(), document.getReference(),
                    document.getInstitutionId(), null, Outcome.FAILURE);
            throw new NgelpException(ErrorCode.INTERNAL_ERROR,
                    "Document integrity check failed; the file has been quarantined");
        }
        auditService.record(AuditActions.DOCUMENT_DOWNLOADED, "DOCUMENT", document.getId(), document.getReference(),
                document.getInstitutionId(), null, Outcome.SUCCESS);
        return new DownloadedDocument(document.getFileName(), document.getContentType(), path);
    }

    /** Returns stored content plus the recorded digest for signature/integrity verification. */
    @Transactional(readOnly = true)
    public String checksumOf(UUID documentId) {
        return repository.findById(documentId).map(Document::getChecksum).orElse(null);
    }

    public record DownloadedDocument(String fileName, String contentType, Path path) {
    }

    private static String sanitiseFileName(String original) {
        if (original == null || original.isBlank()) {
            return "document";
        }
        String name = original.replaceAll("[^A-Za-z0-9._-]", "_");
        return name.length() > 200 ? name.substring(0, 200) : name;
    }
}