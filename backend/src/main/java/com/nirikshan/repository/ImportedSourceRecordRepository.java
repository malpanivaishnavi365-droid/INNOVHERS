package com.nirikshan.repository;

import com.nirikshan.entity.ImportedSourceRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ImportedSourceRecordRepository extends JpaRepository<ImportedSourceRecord, UUID> {
    List<ImportedSourceRecord> findByImportBatchId(UUID importBatchId);
}
