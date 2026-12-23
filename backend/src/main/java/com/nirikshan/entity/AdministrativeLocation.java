package com.nirikshan.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "administrative_locations")
public class AdministrativeLocation {

    @Id
    private UUID id;

    @Column(name = "state_name", nullable = false, length = 120)
    private String stateName;

    @Column(name = "district_name", nullable = false, length = 120)
    private String districtName;

    @Column(name = "tehsil_name", length = 120)
    private String tehsilName;

    @Column(name = "block_name", length = 120)
    private String blockName;

    @Column(name = "village_name", nullable = false, length = 160)
    private String villageName;

    @Column(name = "aliases", columnDefinition = "TEXT")
    private String aliases;

    @Column(name = "import_batch_id")
    private UUID importBatchId;

    @Column(name = "source_row_number")
    private Integer sourceRowNumber;

    @Column(name = "provenance", nullable = false, length = 64)
    private String provenance = "IMPORTED_MASTER";

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public String getStateName() { return stateName; }
    public void setStateName(String stateName) { this.stateName = stateName; }

    public String getDistrictName() { return districtName; }
    public void setDistrictName(String districtName) { this.districtName = districtName; }

    public String getTehsilName() { return tehsilName; }
    public void setTehsilName(String tehsilName) { this.tehsilName = tehsilName; }

    public String getBlockName() { return blockName; }
    public void setBlockName(String blockName) { this.blockName = blockName; }

    public String getVillageName() { return villageName; }
    public void setVillageName(String villageName) { this.villageName = villageName; }

    public String getAliases() { return aliases; }
    public void setAliases(String aliases) { this.aliases = aliases; }

    public UUID getImportBatchId() { return importBatchId; }
    public void setImportBatchId(UUID importBatchId) { this.importBatchId = importBatchId; }

    public Integer getSourceRowNumber() { return sourceRowNumber; }
    public void setSourceRowNumber(Integer sourceRowNumber) { this.sourceRowNumber = sourceRowNumber; }

    public String getProvenance() { return provenance; }
    public void setProvenance(String provenance) { this.provenance = provenance; }

    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
