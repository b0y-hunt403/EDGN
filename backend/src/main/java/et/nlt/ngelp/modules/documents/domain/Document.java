package et.nlt.ngelp.modules.documents.domain;

import java.time.Instant;
import java.util.UUID;

import et.nlt.ngelp.common.persistence.TenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * Secure document metadata (SRS 4.13, 7.4, 8.5). Content bytes are held in encrypted storage; this
 * table records the object key, SHA-256 digest, size, type and access policy so integrity can be
 * verified before release or processing.
 */
@Entity
@Table(name = "document", indexes = {
        @Index(name = "ix_document_institution", columnList = "institution_id"),
        @Index(name = "ix_document_object", columnList = "object_type,object_id"),
        @Index(name = "ix_document_checksum", columnList = "checksum"),
        @Index(name = "ix_document_reference", columnList = "reference", unique = true)
})
public class Document extends TenantEntity {

    @Column(name = "reference", nullable = false, length = 60)
    private String reference;

    @Column(name = "object_type", nullable = false, length = 60)
    private String objectType;

    @Column(name = "object_id", nullable = false, length = 64)
    private String objectId;

    @Column(name = "object_reference", length = 80)
    private String objectReference;

    @Column(name = "document_type", nullable = false, length = 60)
    private String documentType;

    @Column(name = "file_name", nullable = false, length = 300)
    private String fileName;

    @Column(name = "content_type", nullable = false, length = 120)
    private String contentType;

    @Column(name = "size_bytes", nullable = false)
    private Long sizeBytes;

    /** SHA-256 digest computed over the preserved original bytes. */
    @Column(name = "checksum", nullable = false, length = 64)
    private String checksum;

    /** Encrypted storage key. Never a publicly readable URL. */
    @Column(name = "storage_key", nullable = false, length = 400)
    private String storageKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private DocumentStatus status = DocumentStatus.QUARANTINED;

    @Column(name = "legal_hold", nullable = false)
    private boolean legalHold = false;

    @Column(name = "retention_until")
    private Instant retentionUntil;

    @Column(name = "uploaded_by", length = 160)
    private String uploadedBy;

    @Column(name = "classification", length = 30)
    private String classification = "INSTITUTIONAL_CONFIDENTIAL";

    public enum DocumentStatus {
        /** Uploaded but not yet released for processing. */
        QUARANTINED,
        VALIDATED,
        REJECTED,
        SUPERSEDED,
        ARCHIVED
    }

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }

    public String getObjectType() {
        return objectType;
    }

    public void setObjectType(String objectType) {
        this.objectType = objectType;
    }

    public String getObjectId() {
        return objectId;
    }

    public void setObjectId(String objectId) {
        this.objectId = objectId;
    }

    public String getObjectReference() {
        return objectReference;
    }

    public void setObjectReference(String objectReference) {
        this.objectReference = objectReference;
    }

    public String getDocumentType() {
        return documentType;
    }

    public void setDocumentType(String documentType) {
        this.documentType = documentType;
    }

    public String getFileName() {
        return fileName;
    }

    public void setFileName(String fileName) {
        this.fileName = fileName;
    }

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public Long getSizeBytes() {
        return sizeBytes;
    }

    public void setSizeBytes(Long sizeBytes) {
        this.sizeBytes = sizeBytes;
    }

    public String getChecksum() {
        return checksum;
    }

    public void setChecksum(String checksum) {
        this.checksum = checksum;
    }

    public String getStorageKey() {
        return storageKey;
    }

    public void setStorageKey(String storageKey) {
        this.storageKey = storageKey;
    }

    public DocumentStatus getStatus() {
        return status;
    }

    public void setStatus(DocumentStatus status) {
        this.status = status;
    }

    public boolean isLegalHold() {
        return legalHold;
    }

    public void setLegalHold(boolean legalHold) {
        this.legalHold = legalHold;
    }

    public Instant getRetentionUntil() {
        return retentionUntil;
    }

    public void setRetentionUntil(Instant retentionUntil) {
        this.retentionUntil = retentionUntil;
    }

    public String getUploadedBy() {
        return uploadedBy;
    }

    public void setUploadedBy(String uploadedBy) {
        this.uploadedBy = uploadedBy;
    }

    public String getClassification() {
        return classification;
    }

    public void setClassification(String classification) {
        this.classification = classification;
    }
}