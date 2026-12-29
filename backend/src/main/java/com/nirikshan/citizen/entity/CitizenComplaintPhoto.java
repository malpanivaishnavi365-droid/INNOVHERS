package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "citizen_complaint_photos")
public class CitizenComplaintPhoto {
    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "uploaded_by", length = 128, nullable = false)
    private String uploadedBy;

    @Column(name = "file_name", length = 255, nullable = false)
    private String fileName;

    @Column(name = "content_type", length = 64, nullable = false)
    private String contentType;

    @Column(name = "file_size_bytes", nullable = false)
    private long fileSizeBytes;

    @Column(name = "storage_path", length = 512, nullable = false)
    private String storagePath;

    @Column(name = "sha256_checksum", length = 128, nullable = false)
    private String sha256Checksum;

    @Column(name = "latitude")
    private Double latitude;

    @Column(name = "longitude")
    private Double longitude;

    @Column(name = "gps_accuracy_meters")
    private Double gpsAccuracyMeters;

    @Column(name = "gps_available", nullable = false)
    private boolean gpsAvailable = false;

    @Column(name = "captured_at")
    private OffsetDateTime capturedAt;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "evidence_phase", length = 24, nullable = false)
    private String evidencePhase = "BEFORE";

    @Column(name = "perceptual_hash", length = 32)
    private String perceptualHash;

    @Column(name = "crop_signature", length = 128)
    private String cropSignature;

    @Column(name = "blur_score")
    private Double blurScore;

    @Column(name = "brightness_score")
    private Double brightnessScore;

    @Column(name = "image_width")
    private Integer imageWidth;

    @Column(name = "image_height")
    private Integer imageHeight;

    @Column(name = "exif_timestamp_present", nullable = false)
    private boolean exifTimestampPresent = false;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getUploadedBy() { return uploadedBy; }
    public void setUploadedBy(String uploadedBy) { this.uploadedBy = uploadedBy; }
    public String getFileName() { return fileName; }
    public void setFileName(String fileName) { this.fileName = fileName; }
    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }
    public long getFileSizeBytes() { return fileSizeBytes; }
    public void setFileSizeBytes(long fileSizeBytes) { this.fileSizeBytes = fileSizeBytes; }
    public String getStoragePath() { return storagePath; }
    public void setStoragePath(String storagePath) { this.storagePath = storagePath; }
    public String getSha256Checksum() { return sha256Checksum; }
    public void setSha256Checksum(String sha256Checksum) { this.sha256Checksum = sha256Checksum; }
    public Double getLatitude() { return latitude; }
    public void setLatitude(Double latitude) { this.latitude = latitude; }
    public Double getLongitude() { return longitude; }
    public void setLongitude(Double longitude) { this.longitude = longitude; }
    public Double getGpsAccuracyMeters() { return gpsAccuracyMeters; }
    public void setGpsAccuracyMeters(Double gpsAccuracyMeters) { this.gpsAccuracyMeters = gpsAccuracyMeters; }
    public boolean isGpsAvailable() { return gpsAvailable; }
    public void setGpsAvailable(boolean gpsAvailable) { this.gpsAvailable = gpsAvailable; }
    public OffsetDateTime getCapturedAt() { return capturedAt; }
    public void setCapturedAt(OffsetDateTime capturedAt) { this.capturedAt = capturedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public String getEvidencePhase() { return evidencePhase; }
    public void setEvidencePhase(String evidencePhase) { this.evidencePhase = evidencePhase; }
    public String getPerceptualHash() { return perceptualHash; }
    public void setPerceptualHash(String perceptualHash) { this.perceptualHash = perceptualHash; }
    public String getCropSignature() { return cropSignature; }
    public void setCropSignature(String cropSignature) { this.cropSignature = cropSignature; }
    public Double getBlurScore() { return blurScore; }
    public void setBlurScore(Double blurScore) { this.blurScore = blurScore; }
    public Double getBrightnessScore() { return brightnessScore; }
    public void setBrightnessScore(Double brightnessScore) { this.brightnessScore = brightnessScore; }
    public Integer getImageWidth() { return imageWidth; }
    public void setImageWidth(Integer imageWidth) { this.imageWidth = imageWidth; }
    public Integer getImageHeight() { return imageHeight; }
    public void setImageHeight(Integer imageHeight) { this.imageHeight = imageHeight; }
    public boolean isExifTimestampPresent() { return exifTimestampPresent; }
    public void setExifTimestampPresent(boolean exifTimestampPresent) { this.exifTimestampPresent = exifTimestampPresent; }
}
