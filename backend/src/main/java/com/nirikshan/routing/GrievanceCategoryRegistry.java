package com.nirikshan.routing;

import jakarta.persistence.*;
import java.time.OffsetDateTime;

@Entity
@Table(name="grievance_category_registry",
 uniqueConstraints=@UniqueConstraint(name="uq_grievance_category_name_subcategory",columnNames={"category_name","subcategory"}),
 indexes=@Index(name="idx_grievance_category_department_active",columnList="department_code, active"))
public class GrievanceCategoryRegistry {
 @Id @Column(name="category_id",length=4,nullable=false,updatable=false)
 private String categoryId;
 @Column(name="category_name",length=128,nullable=false)
 private String categoryName;
 @Column(name="subcategory",length=255,nullable=false)
 private String subcategory;
 @ManyToOne(fetch=FetchType.LAZY,optional=false)
 @JoinColumn(name="department_code",referencedColumnName="code",nullable=false)
 private Department department;
 @Column(name="sla_days",nullable=false)
 private Integer slaDays;
 @Column(name="sensitive",nullable=false)
 private boolean sensitive;
 @Column(name="identity_hiding",nullable=false)
 private boolean identityHiding;
 @Column(name="default_priority",length=24,nullable=false)
 private String defaultPriority;
 @Column(name="auto_resolution_allowed",nullable=false)
 private boolean autoResolutionAllowed;
 @Column(name="default_assignee",length=128)
 private String defaultAssignee;
 @Column(name="policy_note",columnDefinition="TEXT")
 private String policyNote;
 @Column(name="dataset_version",length=32,nullable=false)
 private String datasetVersion;
 @Column(name="active",nullable=false)
 private boolean active=true;
 @Column(name="created_at",nullable=false)
 private OffsetDateTime createdAt;
 public GrievanceCategoryRegistry() {}
 @PrePersist protected void onCreate(){if(createdAt==null)createdAt=OffsetDateTime.now();}
 public String getCategoryId(){return categoryId;} public void setCategoryId(String v){categoryId=v;}
 public String getCategoryName(){return categoryName;} public void setCategoryName(String v){categoryName=v;}
 public String getSubcategory(){return subcategory;} public void setSubcategory(String v){subcategory=v;}
 public Department getDepartment(){return department;} public void setDepartment(Department v){department=v;}
 public Integer getSlaDays(){return slaDays;} public void setSlaDays(Integer v){slaDays=v;}
 public boolean isSensitive(){return sensitive;} public void setSensitive(boolean v){sensitive=v;}
 public boolean isIdentityHiding(){return identityHiding;} public void setIdentityHiding(boolean v){identityHiding=v;}
 public String getDefaultPriority(){return defaultPriority;} public void setDefaultPriority(String v){defaultPriority=v;}
 public boolean isAutoResolutionAllowed(){return autoResolutionAllowed;} public void setAutoResolutionAllowed(boolean v){autoResolutionAllowed=v;}
 public String getDefaultAssignee(){return defaultAssignee;} public void setDefaultAssignee(String v){defaultAssignee=v;}
 public String getPolicyNote(){return policyNote;} public void setPolicyNote(String v){policyNote=v;}
 public String getDatasetVersion(){return datasetVersion;} public void setDatasetVersion(String v){datasetVersion=v;}
 public boolean isActive(){return active;} public void setActive(boolean v){active=v;}
 public OffsetDateTime getCreatedAt(){return createdAt;} public void setCreatedAt(OffsetDateTime v){createdAt=v;}
}
