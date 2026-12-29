package com.nirikshan.routing;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "departments")
public class Department {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "code", length = 64, nullable = false, unique = true)
    private String code;

    @Column(name = "name", length = 128, nullable = false)
    private String name;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "sla_hours", nullable = false)
    private Integer slaHours = 72;

    @Column(name = "active", nullable = false)
    private Boolean active = Boolean.TRUE;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "service_scope", columnDefinition = "TEXT")
    private String serviceScope;

    @Column(name = "jurisdiction_type", length = 64)
    private String jurisdictionType;

    @Column(name = "jurisdiction_mapping", columnDefinition = "TEXT")
    private String jurisdictionMapping;

    @Column(name = "contact_email_demo", length = 150)
    private String contactEmailDemo;

    @Column(name = "contact_channel", length = 64)
    private String contactChannel;

    @Column(name = "mock_webhook_id", length = 64)
    private String mockWebhookId;

    @Column(name = "is_real_contact", nullable = false)
    private Boolean isRealContact = Boolean.FALSE;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    public Department() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.createdAt == null) this.createdAt = OffsetDateTime.now();
        if (this.slaHours == null) this.slaHours = 72;
        if (this.active == null) this.active = Boolean.TRUE;
        if (this.isRealContact == null) this.isRealContact = Boolean.FALSE;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public Integer getSlaHours() { return slaHours; }
    public void setSlaHours(Integer slaHours) { this.slaHours = slaHours; }
    public Boolean getActive() { return active; }
    public void setActive(Boolean active) { this.active = active; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public String getServiceScope() { return serviceScope; }
    public void setServiceScope(String serviceScope) { this.serviceScope = serviceScope; }
    public String getJurisdictionType() { return jurisdictionType; }
    public void setJurisdictionType(String jurisdictionType) { this.jurisdictionType = jurisdictionType; }
    public String getJurisdictionMapping() { return jurisdictionMapping; }
    public void setJurisdictionMapping(String jurisdictionMapping) { this.jurisdictionMapping = jurisdictionMapping; }
    public String getContactEmailDemo() { return contactEmailDemo; }
    public void setContactEmailDemo(String contactEmailDemo) { this.contactEmailDemo = contactEmailDemo; }
    public String getContactChannel() { return contactChannel; }
    public void setContactChannel(String contactChannel) { this.contactChannel = contactChannel; }
    public String getMockWebhookId() { return mockWebhookId; }
    public void setMockWebhookId(String mockWebhookId) { this.mockWebhookId = mockWebhookId; }
    public Boolean getIsRealContact() { return isRealContact; }
    public void setIsRealContact(Boolean isRealContact) { this.isRealContact = isRealContact; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
}
