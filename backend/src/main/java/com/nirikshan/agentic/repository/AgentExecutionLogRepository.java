package com.nirikshan.agentic.repository;

import com.nirikshan.agentic.entity.AgentExecutionLog;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentExecutionLogRepository extends JpaRepository<AgentExecutionLog, UUID> {
    List<AgentExecutionLog> findAllByOrderByExecutedAtDesc(Pageable pageable);
    Optional<AgentExecutionLog> findFirstByTraceIdAndAgentName(String traceId, String agentName);
}
