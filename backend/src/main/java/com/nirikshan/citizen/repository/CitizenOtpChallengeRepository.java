package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.CitizenOtpChallenge;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

public interface CitizenOtpChallengeRepository extends JpaRepository<CitizenOtpChallenge, UUID> {
    Optional<CitizenOtpChallenge> findTopByMobileNumberOrderByCreatedAtDesc(String mobileNumber);
    long countByMobileNumberAndCreatedAtAfter(String mobileNumber, OffsetDateTime since);
}
