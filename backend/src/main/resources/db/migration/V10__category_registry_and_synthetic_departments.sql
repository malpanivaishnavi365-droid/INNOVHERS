-- V10: HackFusion category registry and synthetic demo departments.
-- Additive only; legacy department rows and workflows are untouched.
DO $$
DECLARE
    expected RECORD;
    existing_name VARCHAR(128);
    existing_description TEXT;
    existing_active BOOLEAN;
BEGIN
    FOR expected IN
        SELECT * FROM (VALUES
            ('D001', 'Public Works Department', 'Road maintenance, potholes, street infrastructure'),
            ('D002', 'Water Supply Department', 'Water supply, pipeline leakage, water quality'),
            ('D003', 'Sanitation Department', 'Waste collection, public cleanliness, drainage cleaning'),
            ('D004', 'Public Health Department', 'Public health facilities, sanitation-related health risks'),
            ('D005', 'Electricity Distribution Department', 'Streetlights, power supply and electrical hazards'),
            ('D006', 'Revenue Department', 'Land records, certificates and revenue administration'),
            ('D007', 'Rural Development Department', 'Gram panchayat services and rural infrastructure'),
            ('D008', 'Municipal Administration', 'Urban civic services, public spaces and municipal assets'),
            ('D009', 'Women and Child Development Department', 'Women and child welfare service access'),
            ('D010', 'Social Justice Department', 'Social welfare scheme access and inclusion'),
            ('D011', 'Education Department', 'Government school facilities and education services'),
            ('D012', 'Transport Department', 'Public transport stops, bus services and road safety'),
            ('D013', 'Agriculture Department', 'Agricultural extension services and input-related grievances'),
            ('D014', 'Animal Husbandry Department', 'Veterinary services and stray/livestock issues'),
            ('D015', 'Food and Civil Supplies Department', 'Public distribution system and ration services'),
            ('D016', 'Police / Public Safety Liaison', 'Public safety concerns requiring authorised review'),
            ('D017', 'District Women Support Cell', 'Confidential women-safety and harassment-related intake'),
            ('D018', 'District Child Protection Unit', 'Child protection and child-safety referrals'),
            ('D019', 'Disaster Management Cell', 'Flooding, storm damage and emergency coordination'),
            ('D020', 'District Grievance Coordination Cell', 'Cross-department routing, tracking and escalation')
        ) AS departments(code, name, description)
    LOOP
        SELECT d.name, d.description, d.active
        INTO existing_name, existing_description, existing_active
        FROM departments d
        WHERE d.code = expected.code;

        IF FOUND AND (
            existing_name IS DISTINCT FROM expected.name
            OR existing_description IS DISTINCT FROM expected.description
            OR existing_active IS DISTINCT FROM TRUE
        ) THEN
            RAISE EXCEPTION
                'Department seed conflict for code %: expected name "%", description "%", active TRUE; existing name "%", description "%", active %',
                expected.code, expected.name, expected.description,
                existing_name, existing_description, existing_active;
        END IF;
    END LOOP;
END $$;

INSERT INTO departments(code,name,description,sla_hours,active) VALUES
('D001','Public Works Department','Road maintenance, potholes, street infrastructure',72,TRUE),
('D002','Water Supply Department','Water supply, pipeline leakage, water quality',72,TRUE),
('D003','Sanitation Department','Waste collection, public cleanliness, drainage cleaning',72,TRUE),
('D004','Public Health Department','Public health facilities, sanitation-related health risks',72,TRUE),
('D005','Electricity Distribution Department','Streetlights, power supply and electrical hazards',72,TRUE),
('D006','Revenue Department','Land records, certificates and revenue administration',72,TRUE),
('D007','Rural Development Department','Gram panchayat services and rural infrastructure',72,TRUE),
('D008','Municipal Administration','Urban civic services, public spaces and municipal assets',72,TRUE),
('D009','Women and Child Development Department','Women and child welfare service access',72,TRUE),
('D010','Social Justice Department','Social welfare scheme access and inclusion',72,TRUE),
('D011','Education Department','Government school facilities and education services',72,TRUE),
('D012','Transport Department','Public transport stops, bus services and road safety',72,TRUE),
('D013','Agriculture Department','Agricultural extension services and input-related grievances',72,TRUE),
('D014','Animal Husbandry Department','Veterinary services and stray/livestock issues',72,TRUE),
('D015','Food and Civil Supplies Department','Public distribution system and ration services',72,TRUE),
('D016','Police / Public Safety Liaison','Public safety concerns requiring authorised review',72,TRUE),
('D017','District Women Support Cell','Confidential women-safety and harassment-related intake',72,TRUE),
('D018','District Child Protection Unit','Child protection and child-safety referrals',72,TRUE),
('D019','Disaster Management Cell','Flooding, storm damage and emergency coordination',72,TRUE),
('D020','District Grievance Coordination Cell','Cross-department routing, tracking and escalation',72,TRUE)
ON CONFLICT(code) DO NOTHING;

CREATE TABLE grievance_category_registry(
 category_id VARCHAR(4) PRIMARY KEY,
 category_name VARCHAR(128) NOT NULL,
 subcategory VARCHAR(255) NOT NULL,
 department_code VARCHAR(64) NOT NULL REFERENCES departments(code),
 sla_days INT NOT NULL CHECK(sla_days>0),
 sensitive BOOLEAN NOT NULL,
 identity_hiding BOOLEAN NOT NULL,
 default_priority VARCHAR(24) NOT NULL,
 auto_resolution_allowed BOOLEAN NOT NULL,
 default_assignee VARCHAR(128),
 policy_note TEXT,
 dataset_version VARCHAR(32) NOT NULL,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT uq_grievance_category_name_subcategory UNIQUE(category_name,subcategory)
);
CREATE INDEX idx_grievance_category_department_active ON grievance_category_registry(department_code,active);

INSERT INTO grievance_category_registry(category_id,category_name,subcategory,department_code,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,default_assignee,policy_note,dataset_version) VALUES
('C001','Roads and Infrastructure','Potholes / damaged roads','D001',5,FALSE,FALSE,'HIGH',TRUE,'Public Works Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C002','Roads and Infrastructure','Footpath / sidewalk damage','D001',7,FALSE,FALSE,'MEDIUM',TRUE,'Public Works Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C003','Water Supply','Pipeline leakage','D002',3,FALSE,FALSE,'HIGH',TRUE,'Water Supply Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C004','Water Supply','Irregular water supply','D002',5,FALSE,FALSE,'MEDIUM',TRUE,'Water Supply Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C005','Water Supply','Water quality concern','D002',2,FALSE,FALSE,'HIGH',TRUE,'Water Supply Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C006','Sanitation and Waste','Missed waste collection','D003',2,FALSE,FALSE,'MEDIUM',TRUE,'Sanitation Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C007','Sanitation and Waste','Open dumping / litter','D003',4,FALSE,FALSE,'MEDIUM',TRUE,'Sanitation Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C008','Drainage and Flooding','Blocked drainage','D003',2,FALSE,FALSE,'HIGH',TRUE,'Sanitation Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C009','Street Lighting and Electricity','Streetlight not working','D005',5,FALSE,FALSE,'MEDIUM',TRUE,'Electricity Distribution Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C010','Street Lighting and Electricity','Exposed wire / electrical hazard','D005',1,TRUE,TRUE,'CRITICAL',FALSE,'Electricity Distribution Department - Duty Officer (Demo)','Mandatory human review; never auto-close.','HACKFUSION_V1'),
('C011','Public Health Services','Public health centre facility issue','D004',5,FALSE,FALSE,'MEDIUM',TRUE,'Public Health Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C012','Public Health Services','Unsafe public sanitation condition','D004',2,FALSE,FALSE,'HIGH',TRUE,'Public Health Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C013','Revenue and Land Records','Delayed certificate / record service','D006',10,FALSE,FALSE,'LOW',TRUE,'Revenue Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C014','Revenue and Land Records','Land record correction request','D006',15,FALSE,FALSE,'MEDIUM',TRUE,'Revenue Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C015','Rural Civic Services','Gram panchayat service issue','D007',7,FALSE,FALSE,'MEDIUM',TRUE,'Rural Development Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C016','Municipal Civic Services','Public park / public space maintenance','D008',7,FALSE,FALSE,'LOW',TRUE,'Municipal Administration - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C017','Women and Child Welfare','Women safety / harassment concern','D017',1,TRUE,TRUE,'CRITICAL',FALSE,'District Women Support Cell - Duty Officer (Demo)','Mandatory human review; never auto-close.','HACKFUSION_V1'),
('C018','Women and Child Welfare','Child safety / protection concern','D018',1,TRUE,TRUE,'CRITICAL',FALSE,'District Child Protection Unit - Duty Officer (Demo)','Mandatory human review; never auto-close.','HACKFUSION_V1'),
('C019','Social Welfare','Welfare scheme application delay','D010',10,FALSE,FALSE,'MEDIUM',TRUE,'Social Justice Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C020','Education','Government school infrastructure issue','D011',7,FALSE,FALSE,'MEDIUM',TRUE,'Education Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C021','Transport','Bus stop / public transport facility issue','D012',5,FALSE,FALSE,'MEDIUM',TRUE,'Transport Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C022','Agriculture','Agricultural extension service request','D013',7,FALSE,FALSE,'MEDIUM',TRUE,'Agriculture Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C023','Agriculture','Irrigation support / canal maintenance','D013',5,FALSE,FALSE,'HIGH',TRUE,'Agriculture Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C024','Animal Husbandry','Veterinary service access issue','D014',3,FALSE,FALSE,'MEDIUM',TRUE,'Animal Husbandry Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C025','Food and Civil Supplies','Ration shop service grievance','D015',7,FALSE,FALSE,'MEDIUM',TRUE,'Food and Civil Supplies Department - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C026','Public Safety','Threat / immediate public safety concern','D016',1,TRUE,TRUE,'CRITICAL',FALSE,'Police / Public Safety Liaison - Duty Officer (Demo)','Mandatory human review; never auto-close.','HACKFUSION_V1'),
('C027','Disaster Management','Localised flooding / storm damage','D019',1,FALSE,FALSE,'CRITICAL',TRUE,'Disaster Management Cell - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C028','District Coordination','Complaint routed to wrong department','D020',3,FALSE,FALSE,'LOW',TRUE,'District Grievance Coordination Cell - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C029','District Coordination','Repeated unresolved civic issue','D020',5,FALSE,FALSE,'HIGH',TRUE,'District Grievance Coordination Cell - Duty Officer (Demo)','AI may recommend routing; closure must follow configured policy and human/customer confirmation.','HACKFUSION_V1'),
('C030','Public Health Services','Confidential medical-service access concern','D004',3,TRUE,TRUE,'HIGH',FALSE,'Public Health Department - Duty Officer (Demo)','Mandatory human review; never auto-close.','HACKFUSION_V1');
