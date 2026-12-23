package com.nirikshan.importing;

import com.nirikshan.entity.SourceImportBatch;
import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "import_row_errors")
public class ImportRowError {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "batch_id", nullable = false)
    private SourceImportBatch batch;

    @Column(name = "row_number", nullable = false)
    private Integer rowNumber;

    @Column(name = "field_name", length = 128)
    private String fieldName;

    @Column(name = "error_code", length = 64, nullable = false)
    private String errorCode;

    @Column(name = "error_message", columnDefinition = "TEXT", nullable = false)
    private String errorMessage;

    @Column(name = "raw_row_preview", columnDefinition = "TEXT")
    private String rawRowPreview;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public ImportRowError() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.createdAt == null) this.createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public SourceImportBatch getBatch() { return batch; }
    public void setBatch(SourceImportBatch batch) { this.batch = batch; }
    public Integer getRowNumber() { return rowNumber; }
    public void setRowNumber(Integer rowNumber) { this.rowNumber = rowNumber; }
    public String getFieldName() { return fieldName; }
    public void setFieldName(String fieldName) { this.fieldName = fieldName; }
    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String errorCode) { this.errorCode = errorCode; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public String getRawRowPreview() { return rawRowPreview; }
    public void setRawRowPreview(String rawRowPreview) { this.rawRowPreview = rawRowPreview; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
