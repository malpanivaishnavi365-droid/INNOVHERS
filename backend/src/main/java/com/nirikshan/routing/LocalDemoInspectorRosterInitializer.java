package com.nirikshan.routing;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Populates synthetic Field Inspector roster entries strictly in the local-demo profile
 * so department-specific routing can be demonstrated without modifying production data.
 */
@Component
@Profile("local-demo")
public class LocalDemoInspectorRosterInitializer implements ApplicationRunner {

    private record SeedInspector(
            String actorRef,
            String fullName,
            String specialization,
            String state,
            String district,
            String blockTehsil
    ) {}

    private static final List<SeedInspector> DEMO_INSPECTORS = List.of(
            new SeedInspector("usr-inspector-water-sbn", "Demo Water Inspector (Sambhajinagar)", "WATER", "Maharashtra", "Sambhajinagar", "Gangapur"),
            new SeedInspector("usr-inspector-health-sbn", "Demo Health Inspector (Sambhajinagar)", "HEALTH", "Maharashtra", "Sambhajinagar", "Paithan"),
            new SeedInspector("usr-inspector-roads-sbn", "Demo Roads Inspector (Sambhajinagar)", "ROADS_CIVIL", "Maharashtra", "Sambhajinagar", "Gangapur"),
            new SeedInspector("usr-inspector-water-ahm", "Demo Water Inspector (Ahilyanagar)", "WATER", "Maharashtra", "Ahilyanagar", "Rahata"),
            new SeedInspector("usr-inspector-health-ahm", "Demo Health Inspector (Ahilyanagar)", "HEALTH", "Maharashtra", "Ahilyanagar", "Rahata"),
            new SeedInspector("usr-inspector-roads-pune", "Demo Roads Inspector (Pune)", "ROADS_CIVIL", "Maharashtra", "Pune", "Maval"),
            new SeedInspector("usr-inspector-edu-pune", "Demo Education Inspector (Pune)", "EDUCATION", "Maharashtra", "Pune", "Haveli"),
            new SeedInspector("usr-inspector-elec-pune", "Demo Electrical Inspector (Pune)", "ELECTRICAL", "Maharashtra", "Pune", "Haveli"),
            new SeedInspector("usr-inspector-water-vns", "Demo Water Inspector (Varanasi)", "WATER", "Uttar Pradesh", "Varanasi", "Pindra"),
            new SeedInspector("usr-inspector-varanasi", "Field Inspector (Varanasi)", "COMMUNITY_BUILDINGS", "Uttar Pradesh", "Varanasi", "Pindra")
    );

    private final DepartmentRepository departmentRepository;
    private final InspectorProfileRepository inspectorProfileRepository;

    public LocalDemoInspectorRosterInitializer(
            DepartmentRepository departmentRepository,
            InspectorProfileRepository inspectorProfileRepository) {
        this.departmentRepository = departmentRepository;
        this.inspectorProfileRepository = inspectorProfileRepository;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        for (SeedInspector seed : DEMO_INSPECTORS) {
            if (inspectorProfileRepository.findByActorRef(seed.actorRef()).isPresent()) {
                continue;
            }
            Department dept = departmentRepository.findByCodeIgnoreCase(seed.specialization()).orElse(null);
            if (dept == null) {
                continue;
            }
            InspectorProfile profile = new InspectorProfile();
            profile.setActorRef(seed.actorRef());
            profile.setFullName(seed.fullName());
            profile.setDepartment(dept);
            profile.setSpecialization(seed.specialization());
            profile.setState(seed.state());
            profile.setDistrict(seed.district());
            profile.setBlockTehsil(seed.blockTehsil());
            profile.setAvailable(Boolean.TRUE);
            profile.setActiveWorkload(0);
            profile.setMaxWorkload(10);
            inspectorProfileRepository.save(profile);
        }
    }
}
