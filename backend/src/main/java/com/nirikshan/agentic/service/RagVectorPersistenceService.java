package com.nirikshan.agentic.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Array;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Persistent PostgreSQL 384d vector storage and retrieval service for RAG case memory
 * and duplicate detection (uses DOUBLE PRECISION[] since pgvector is unavailable on PG17).
 */
@Service
public class RagVectorPersistenceService {

    private static final Logger log = LoggerFactory.getLogger(RagVectorPersistenceService.class);
    private static final int EMBEDDING_DIM = 384;

    private final JdbcTemplate jdbcTemplate;
    private final RestClient aiRestClient;

    public RagVectorPersistenceService(
            JdbcTemplate jdbcTemplate,
            RestClient.Builder restClientBuilder,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiBaseUrl) {
        this.jdbcTemplate = jdbcTemplate;
        this.aiRestClient = restClientBuilder.baseUrl(aiBaseUrl).build();
    }

    @Transactional
    public Map<String, Object> backfillHistoricalEmbeddings() {
        List<Map<String, Object>> missing = jdbcTemplate.queryForList(
                """
                SELECT grievance_id, complaint_text, category, subcategory,
                       broad_location_taluka, broad_location_locality
                FROM historical_grievance_cases
                WHERE embedding_384 IS NULL
                ORDER BY grievance_id
                """
        );
        if (missing.isEmpty()) {
            return getRagStats();
        }

        int updated = 0;
        int chunkSize = 200;
        for (int start = 0; start < missing.size(); start += chunkSize) {
            List<Map<String, Object>> chunk = missing.subList(start, Math.min(start + chunkSize, missing.size()));
            List<String> texts = new ArrayList<>(chunk.size());
            for (Map<String, Object> row : chunk) {
                texts.add(String.format("%s %s %s %s %s",
                        str(row.get("complaint_text")),
                        str(row.get("category")),
                        str(row.get("subcategory")),
                        str(row.get("broad_location_taluka")),
                        str(row.get("broad_location_locality"))).trim());
            }
            List<List<Double>> vectors = computeBatchEmbeddings(texts);
            List<Map<String, Object>> finalChunk = chunk;
            jdbcTemplate.batchUpdate(
                    "UPDATE historical_grievance_cases SET embedding_384 = ?, embedding_dim = 384 WHERE grievance_id = ?",
                    new org.springframework.jdbc.core.BatchPreparedStatementSetter() {
                        @Override
                        public void setValues(PreparedStatement ps, int i) throws java.sql.SQLException {
                            Double[] arr = vectors.get(i).toArray(new Double[0]);
                            ps.setArray(1, ps.getConnection().createArrayOf("float8", arr));
                            ps.setString(2, str(finalChunk.get(i).get("grievance_id")));
                        }
                        @Override
                        public int getBatchSize() {
                            return finalChunk.size();
                        }
                    }
            );
            updated += chunk.size();
        }
        log.info("Backfilled {} persistent 384d embeddings in historical_grievance_cases.", updated);
        Map<String, Object> stats = new LinkedHashMap<>(getRagStats());
        stats.put("backfilledCount", updated);
        return stats;
    }

    @Transactional
    public void persistCitizenRequestEmbedding(UUID requestId, String textContext) {
        if (requestId == null || textContext == null || textContext.isBlank()) {
            return;
        }
        List<List<Double>> vectors = computeBatchEmbeddings(List.of(textContext));
        if (vectors.isEmpty()) return;
        Double[] arr = vectors.get(0).toArray(new Double[0]);
        jdbcTemplate.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "UPDATE citizen_development_requests SET embedding_384 = ?, embedding_dim = 384 WHERE id = ?");
            Array sqlArr = con.createArrayOf("float8", arr);
            ps.setArray(1, sqlArr);
            ps.setObject(2, requestId);
            return ps;
        });
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getPersistedCasesForRag(int limit) {
        int bounded = Math.max(1, Math.min(limit, 1200));
        List<Map<String, Object>> cases = new ArrayList<>();

        List<Map<String, Object>> histRows = jdbcTemplate.query(
                """
                SELECT grievance_id, complaint_text, category_id, category, subcategory,
                       broad_location_taluka, broad_location_locality, submission_date,
                       resolution_text, data_origin, embedding_384
                FROM historical_grievance_cases
                WHERE embedding_384 IS NOT NULL
                ORDER BY grievance_id
                LIMIT ?
                """,
                (rs, idx) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("referenceId", rs.getString("grievance_id"));
                    m.put("title", rs.getString("subcategory"));
                    m.put("description", rs.getString("complaint_text"));
                    m.put("categoryId", rs.getString("category_id"));
                    m.put("category", rs.getString("category"));
                    m.put("subcategory", rs.getString("subcategory"));
                    m.put("district", "Nanded");
                    m.put("broad_location_taluka", rs.getString("broad_location_taluka"));
                    m.put("broad_location_locality", rs.getString("broad_location_locality"));
                    m.put("submissionDate", rs.getString("submission_date"));
                    m.put("resolutionSummary", rs.getString("resolution_text"));
                    m.put("sourceType", rs.getString("data_origin"));
                    m.put("embedding384", toDoubleList(rs.getArray("embedding_384")));
                    return m;
                },
                bounded
        );
        cases.addAll(histRows);

        List<Map<String, Object>> citizenRows = jdbcTemplate.query(
                """
                SELECT reference_id, title, description, category_id, category, subcategory,
                       district, block_taluka, village_locality, created_at, embedding_384
                FROM citizen_development_requests
                WHERE is_confidential = FALSE AND embedding_384 IS NOT NULL
                ORDER BY created_at DESC
                LIMIT 200
                """,
                (rs, idx) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("referenceId", rs.getString("reference_id"));
                    m.put("title", rs.getString("title"));
                    m.put("description", rs.getString("description"));
                    m.put("categoryId", rs.getString("category_id"));
                    m.put("category", rs.getString("category"));
                    m.put("subcategory", rs.getString("subcategory"));
                    m.put("district", rs.getString("district"));
                    m.put("broad_location_taluka", rs.getString("block_taluka"));
                    m.put("broad_location_locality", rs.getString("village_locality"));
                    m.put("submissionDate", rs.getString("created_at"));
                    m.put("sourceType", "CITIZEN_CASE");
                    m.put("embedding384", toDoubleList(rs.getArray("embedding_384")));
                    return m;
                }
        );
        cases.addAll(citizenRows);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("vectorStorageMode", "POSTGRES_DOUBLE_PRECISION_ARRAY_384D");
        response.put("embeddingDim", EMBEDDING_DIM);
        response.put("count", cases.size());
        response.put("cases", cases);
        return response;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getRagStats() {
        Long histTotal = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM historical_grievance_cases", Long.class);
        Long histEmbedded = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM historical_grievance_cases WHERE embedding_384 IS NOT NULL", Long.class);
        Long citizenEmbedded = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM citizen_development_requests WHERE embedding_384 IS NOT NULL", Long.class);
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("vectorStorageMode", "POSTGRES_DOUBLE_PRECISION_ARRAY_384D");
        stats.put("embeddingDim", EMBEDDING_DIM);
        stats.put("historicalTotal", histTotal != null ? histTotal : 0L);
        stats.put("historicalWithEmbeddings", histEmbedded != null ? histEmbedded : 0L);
        stats.put("citizenWithEmbeddings", citizenEmbedded != null ? citizenEmbedded : 0L);
        return stats;
    }

    private List<List<Double>> computeBatchEmbeddings(List<String> texts) {
        try {
            Map<String, Object> resp = aiRestClient.post()
                    .uri("/api/v1/ai/agents/embed-batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("texts", texts))
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (resp != null && resp.get("embeddings") instanceof List<?> rawList && rawList.size() == texts.size()) {
                List<List<Double>> out = new ArrayList<>(rawList.size());
                for (Object item : rawList) {
                    if (item instanceof List<?> nums) {
                        List<Double> vec = new ArrayList<>(nums.size());
                        for (Object n : nums) {
                            vec.add(n instanceof Number num ? num.doubleValue() : 0.0);
                        }
                        out.add(vec);
                    }
                }
                if (out.size() == texts.size()) {
                    return out;
                }
            }
        } catch (Exception ex) {
            log.warn("AI service /embed-batch unavailable ({}); using deterministic local 384d fallback.", ex.getMessage());
        }
        List<List<Double>> fallback = new ArrayList<>(texts.size());
        for (String t : texts) {
            fallback.add(deterministicFallback384d(t));
        }
        return fallback;
    }

    private static List<Double> deterministicFallback384d(String text) {
        double[] vec = new double[EMBEDDING_DIM];
        if (text != null && !text.isBlank()) {
            String[] tokens = text.toLowerCase().split("[^\\p{L}\\p{Nd}]+");
            try {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                for (String tok : tokens) {
                    if (tok.length() < 2) continue;
                    byte[] h = md.digest(("tok:" + tok).getBytes(StandardCharsets.UTF_8));
                    int idx = ((h[0] & 0xFF) | ((h[1] & 0xFF) << 8)) % EMBEDDING_DIM;
                    double sign = (h[2] & 1) == 0 ? 1.0 : -1.0;
                    vec[idx] += sign;
                }
            } catch (Exception ignored) {
            }
        }
        double norm = 0.0;
        for (double v : vec) norm += v * v;
        norm = Math.sqrt(norm);
        List<Double> out = new ArrayList<>(EMBEDDING_DIM);
        for (double v : vec) out.add(norm > 0.0 ? v / norm : 0.0);
        return out;
    }

    private static List<Double> toDoubleList(Array sqlArray) {
        if (sqlArray == null) return List.of();
        try {
            Object raw = sqlArray.getArray();
            if (raw instanceof Double[] arr) {
                List<Double> list = new ArrayList<>(arr.length);
                for (Double d : arr) list.add(d != null ? d : 0.0);
                return list;
            }
            if (raw instanceof double[] arr) {
                List<Double> list = new ArrayList<>(arr.length);
                for (double d : arr) list.add(d);
                return list;
            }
        } catch (Exception ignored) {
        }
        return List.of();
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }
}
