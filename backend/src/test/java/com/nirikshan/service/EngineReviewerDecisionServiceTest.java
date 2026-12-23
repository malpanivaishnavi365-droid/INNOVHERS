package com.nirikshan.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.EngineAssessmentResult;
import com.nirikshan.entity.EngineReviewerDecision;
import com.nirikshan.entity.Project;
import com.nirikshan.entity.ProjectRiskAssessment;
import com.nirikshan.repository.EngineAssessmentResultRepository;
import com.nirikshan.repository.EngineReviewerDecisionRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EngineReviewerDecisionServiceTest {

    @Mock private EngineReviewerDecisionRepository decisionRepository;
    @Mock private EngineAssessmentResultRepository engineResultRepository;
    @Mock private ProjectRepository projectRepository;

    private EngineReviewerDecisionService service;

    @BeforeEach
    void setUp() {
        service = new EngineReviewerDecisionService(
                decisionRepository, engineResultRepository, projectRepository, new AuditService()
        );
    }

    @Test
    @DisplayName("Persists APPROVE/REJECT/REVERIFY reviewer decision linked to engine result and project")
    void testRecordReviewerDecision() {
        UUID projectId = UUID.randomUUID();
        UUID resultId = UUID.randomUUID();

        Project project = new Project();
        project.setId(projectId);
        project.setWorkCode("MPLADS-2024-VNS-001");
        project.setDistrict("Varanasi");
        project.setState("Uttar Pradesh");

        ProjectRiskAssessment assessment = new ProjectRiskAssessment();
        assessment.setProject(project);

        EngineAssessmentResult engResult = new EngineAssessmentResult();
        engResult.setId(resultId);
        engResult.setEngineName("Cost Anomaly Detection Engine");
        engResult.setRiskAssessment(assessment);

        when(projectRepository.findById(projectId)).thenReturn(Optional.of(project));
        when(engineResultRepository.findById(resultId)).thenReturn(Optional.of(engResult));
        when(decisionRepository.save(any())).thenAnswer(inv -> {
            EngineReviewerDecision d = inv.getArgument(0);
            if (d.getId() == null) d.setId(UUID.randomUUID());
            return d;
        });

        var scope = new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);
        var dto = service.recordDecision(
                projectId,
                new EngineReviewerDecisionService.EngineDecisionRequest(resultId, "REVERIFY", "Check MB unit rates on site"),
                "usr-reviewer-varanasi",
                scope
        );

        assertEquals("REVERIFY", dto.decision());
        assertEquals("Cost Anomaly Detection Engine", dto.engineName());
        assertEquals("usr-reviewer-varanasi", dto.reviewerActor());
        verify(decisionRepository, times(1)).save(any(EngineReviewerDecision.class));
    }
}
