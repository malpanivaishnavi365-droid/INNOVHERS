package com.nirikshan.importing;

import com.nirikshan.entity.SourceImportBatch;
import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "import_batch_mappings")
public class ImportBatchMapping {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "batch_id", nullable = false)
    private SourceImportBatch batch;

    @Column(name = "source_column", length = 128, nullable = false)
    private String sourceColumn;

    @Column(name = "target_field", length = 128, nullable = false)
    private String targetField;

    @Column(name = "required", nullable = false)
    private Boolean required = Boolean.FALSE;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public ImportBatchMapping() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.createdAt == null) this.createdAt = OffsetDateTime.now();
        if (this.required == null) this.required = Boolean.FALSE;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public SourceImportBatch getBatch() { return batch; }
    public void setBatch(SourceImportBatch batch) { this.batch = batch; }
    public String getSourceColumn() { return sourceColumn; }
    public void setSourceColumn(String sourceColumn) { this.sourceColumn = sourceColumn; }
    public String getTargetField() { return targetField; }
    public void setTargetField(String targetField) { this.targetField = targetField; }
    public Boolean getRequired() { return required; }
    public void setRequired(Boolean required) { this.required = required; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
