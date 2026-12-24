package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.CitizenAccount;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface CitizenAccountRepository extends JpaRepository<CitizenAccount, UUID> {
    Optional<CitizenAccount> findByMobileNumber(String mobileNumber);
}
