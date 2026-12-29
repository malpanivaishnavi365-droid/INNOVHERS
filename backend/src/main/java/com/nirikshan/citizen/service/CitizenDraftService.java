package com.nirikshan.citizen.service;

import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenComplaintDraft;
import com.nirikshan.citizen.repository.CitizenComplaintDraftRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class CitizenDraftService {

    private static final Set<String> ALLOWED_DRAFT_STATUSES = Set.of(
            "DRAFT", "PENDING_SUBMISSION", "SUBMITTED", "SUBMISSION_FAILED"
    );

    public record DraftPayload(
            UUID id,
            String title,
            String category,
            String categoryId,
            String subcategory,
            String state,
            String district,
            String blockTaluka,
            String gramPanchayat,
            String villageLocality,
            String description,
            String reasonForNeed,
            Integer estimatedPeopleAffected,
            BigDecimal latitude,
            BigDecimal longitude,
            String answersJson,
            String attachmentMetaJson,
            String draftStatus,
            String clientSubmissionId
    ) {}

    public record DraftDto(
            UUID id,
            String title,
            String category,
            String categoryId,
            String subcategory,
            String state,
            String district,
            String blockTaluka,
            String gramPanchayat,
            String villageLocality,
            String description,
            String reasonForNeed,
            Integer estimatedPeopleAffected,
            BigDecimal latitude,
            BigDecimal longitude,
            String answersJson,
            String attachmentMetaJson,
            String draftStatus,
            String clientSubmissionId,
            OffsetDateTime lastSavedAt,
            OffsetDateTime updatedAt
    ) {}

    private final CitizenComplaintDraftRepository draftRepository;
    private final CitizenAuthService citizenAuthService;

    public CitizenDraftService(
            CitizenComplaintDraftRepository draftRepository,
            CitizenAuthService citizenAuthService) {
        this.draftRepository = draftRepository;
        this.citizenAuthService = citizenAuthService;
    }

    public CitizenAccount requireCitizen(String citizenToken) {
        return citizenAuthService.verifySessionToken(citizenToken)
                .orElseThrow(() -> new AccessDeniedException("Citizen authentication required to manage drafts."));
    }

    @Transactional(readOnly = true)
    public List<DraftDto> listMyDrafts(String citizenToken) {
        CitizenAccount acc = requireCitizen(citizenToken);
        return draftRepository.findByCitizenAccountIdOrderByUpdatedAtDesc(acc.getId())
                .stream()
                .map(CitizenDraftService::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public DraftDto getMyDraft(String citizenToken, UUID draftId) {
        CitizenAccount acc = requireCitizen(citizenToken);
        CitizenComplaintDraft draft = draftRepository.findByIdAndCitizenAccountId(draftId, acc.getId())
                .orElseThrow(() -> new AccessDeniedException("Draft not found or access denied."));
        return toDto(draft);
    }

    @Transactional
    public DraftDto saveOrUpdateDraft(String citizenToken, UUID pathDraftId, DraftPayload payload) {
        CitizenAccount acc = requireCitizen(citizenToken);
        UUID targetId = pathDraftId != null ? pathDraftId : payload.id();
        CitizenComplaintDraft draft;
        if (targetId != null) {
            draft = draftRepository.findById(targetId).orElse(null);
            if (draft != null && !draft.getCitizenAccountId().equals(acc.getId())) {
                throw new AccessDeniedException("Cannot modify another citizen's draft.");
            }
            if (draft == null) {
                draft = new CitizenComplaintDraft();
                draft.setId(targetId);
                draft.setCitizenAccountId(acc.getId());
            }
        } else {
            draft = new CitizenComplaintDraft();
            draft.setCitizenAccountId(acc.getId());
        }

        draft.setTitle(trimMax(payload.title(), 300));
        draft.setCategory(trimMax(payload.category(), 64));
        draft.setCategoryId(trimMax(payload.categoryId(), 16));
        draft.setSubcategory(trimMax(payload.subcategory(), 255));
        draft.setState(trimMax(payload.state(), 100));
        draft.setDistrict(trimMax(payload.district(), 100));
        draft.setBlockTaluka(trimMax(payload.blockTaluka(), 100));
        draft.setGramPanchayat(trimMax(payload.gramPanchayat(), 150));
        draft.setVillageLocality(trimMax(payload.villageLocality(), 150));
        draft.setDescription(trimMax(payload.description(), 4000));
        draft.setReasonForNeed(trimMax(payload.reasonForNeed(), 2000));
        draft.setEstimatedPeopleAffected(payload.estimatedPeopleAffected());
        draft.setLatitude(payload.latitude());
        draft.setLongitude(payload.longitude());
        draft.setAnswersJson(trimMax(payload.answersJson(), 8000));
        draft.setAttachmentMetaJson(trimMax(payload.attachmentMetaJson(), 8000));
        draft.setClientSubmissionId(trimMax(payload.clientSubmissionId(), 128));

        String requestedStatus = payload.draftStatus() != null ? payload.draftStatus().trim().toUpperCase() : "DRAFT";
        draft.setDraftStatus(ALLOWED_DRAFT_STATUSES.contains(requestedStatus) ? requestedStatus : "DRAFT");
        draft.setLastSavedAt(OffsetDateTime.now());

        return toDto(draftRepository.save(draft));
    }

    @Transactional
    public void deleteMyDraft(String citizenToken, UUID draftId) {
        CitizenAccount acc = requireCitizen(citizenToken);
        CitizenComplaintDraft draft = draftRepository.findById(draftId)
                .orElseThrow(() -> new IllegalArgumentException("Draft not found."));
        if (!draft.getCitizenAccountId().equals(acc.getId())) {
            throw new AccessDeniedException("Cannot delete another citizen's draft.");
        }
        draftRepository.delete(draft);
    }

    private static String trimMax(String v, int max) {
        if (v == null) return null;
        String t = v.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static DraftDto toDto(CitizenComplaintDraft d) {
        return new DraftDto(
                d.getId(),
                d.getTitle(),
                d.getCategory(),
                d.getCategoryId(),
                d.getSubcategory(),
                d.getState(),
                d.getDistrict(),
                d.getBlockTaluka(),
                d.getGramPanchayat(),
                d.getVillageLocality(),
                d.getDescription(),
                d.getReasonForNeed(),
                d.getEstimatedPeopleAffected(),
                d.getLatitude(),
                d.getLongitude(),
                d.getAnswersJson(),
                d.getAttachmentMetaJson(),
                d.getDraftStatus(),
                d.getClientSubmissionId(),
                d.getLastSavedAt(),
                d.getUpdatedAt()
        );
    }
}
