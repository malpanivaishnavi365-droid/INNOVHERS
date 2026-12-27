package com.nirikshan.migration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class FlywayV10CategoryRegistryMigrationTest {

    private String migration() throws Exception {
        ClassPathResource resource = new ClassPathResource(
                "db/migration/V10__category_registry_and_synthetic_departments.sql");
        assertTrue(resource.exists(), "V10 migration script must exist on the classpath");
        return resource.getContentAsString(StandardCharsets.UTF_8);
    }

    private Path repositoryFile(String relativePath) {
        Path directory = Path.of("").toAbsolutePath();
        while (directory != null) {
            Path candidate = directory.resolve(relativePath);
            if (Files.isRegularFile(candidate)) {
                return candidate;
            }
            directory = directory.getParent();
        }
        throw new AssertionError("Could not locate repository file: " + relativePath);
    }

    private List<List<String>> readCsv(String relativePath) throws Exception {
        List<String> lines = Files.readAllLines(repositoryFile(relativePath), StandardCharsets.UTF_8);
        List<List<String>> rows = new ArrayList<>();
        for (int i = 1; i < lines.size(); i++) {
            rows.add(parseCsvLine(lines.get(i)));
        }
        return rows;
    }

    private List<String> parseCsvLine(String line) {
        List<String> values = new ArrayList<>();
        StringBuilder value = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char current = line.charAt(i);
            if (current == '"') {
                if (quoted && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    value.append('"');
                    i++;
                } else {
                    quoted = !quoted;
                }
            } else if (current == ',' && !quoted) {
                values.add(value.toString());
                value.setLength(0);
            } else {
                value.append(current);
            }
        }
        values.add(value.toString());
        return values;
    }

    private List<String> parseSqlValues(String line) {
        String row = line.trim();
        if (row.endsWith(",") || row.endsWith(";")) {
            row = row.substring(0, row.length() - 1);
        }
        assertTrue(row.startsWith("(") && row.endsWith(")"), "Not a SQL values row: " + line);

        List<String> values = new ArrayList<>();
        StringBuilder value = new StringBuilder();
        boolean quoted = false;
        for (int i = 1; i < row.length() - 1; i++) {
            char current = row.charAt(i);
            if (current == '\'') {
                if (quoted && i + 1 < row.length() - 1 && row.charAt(i + 1) == '\'') {
                    value.append('\'');
                    i++;
                } else {
                    quoted = !quoted;
                }
            } else if (current == ',' && !quoted) {
                values.add(value.toString());
                value.setLength(0);
            } else {
                value.append(current);
            }
        }
        values.add(value.toString());
        return values;
    }

    private List<String> sqlRows(String sql, String insertStatement, String idPrefix) {
        int insertStart = sql.indexOf(insertStatement);
        assertTrue(insertStart >= 0, "Missing insert statement: " + insertStatement);
        return sql.substring(insertStart).lines()
                .map(String::strip)
                .filter(line -> line.startsWith("('" + idPrefix))
                .toList();
    }

    @Test
    @DisplayName("All 30 category rows match the category master CSV exactly")
    void allCategoryRowsMatchCsv() throws Exception {
        String sql = migration();
        List<List<String>> csvRows = readCsv("ai-service/data/grievance_category_master.csv");
        List<String> sqlRows = sqlRows(sql, "INSERT INTO grievance_category_registry(", "C");

        assertEquals(30, csvRows.size());
        assertEquals(30, sqlRows.size());

        for (int i = 0; i < csvRows.size(); i++) {
            List<String> csv = csvRows.get(i);
            List<String> expected = List.of(
                    csv.get(0), csv.get(1), csv.get(2), csv.get(3), csv.get(6),
                    csv.get(7).toUpperCase(), csv.get(8).toUpperCase(), csv.get(9),
                    csv.get(10).toUpperCase(), csv.get(5), csv.get(11), "HACKFUSION_V1");
            assertEquals(expected, parseSqlValues(sqlRows.get(i)), "Category row " + csv.get(0));
        }
    }

    @Test
    @DisplayName("All 20 department codes, names, and descriptions match the directory CSV")
    void allDepartmentRowsMatchCsv() throws Exception {
        String sql = migration();
        List<List<String>> csvRows = readCsv("ai-service/data/department_directory.csv");
        List<String> sqlRows = sqlRows(sql, "INSERT INTO departments(", "D");

        assertEquals(20, csvRows.size());
        assertEquals(20, sqlRows.size());

        for (int i = 0; i < csvRows.size(); i++) {
            List<String> csv = csvRows.get(i);
            List<String> expected = List.of(csv.get(0), csv.get(1), csv.get(2), "72", "TRUE");
            assertEquals(expected, parseSqlValues(sqlRows.get(i)), "Department row " + csv.get(0));
        }
    }

    @Test
    @DisplayName("V10 leaves all six V5 legacy department seed rows unchanged")
    void legacyDepartmentSeedsRemainUnchanged() throws Exception {
        String v5 = new ClassPathResource(
                "db/migration/V5__departments_routing_public_updates_and_imports.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        String v10 = migration();
        List<String> legacyRows = List.of(
                "('10000000-0000-0000-0000-000000000001', 'WATER', 'Water',",
                "('10000000-0000-0000-0000-000000000002', 'HEALTH', 'Health Infrastructure',",
                "('10000000-0000-0000-0000-000000000003', 'ROADS_CIVIL', 'Roads and Civil Works',",
                "('10000000-0000-0000-0000-000000000004', 'EDUCATION', 'Education Infrastructure',",
                "('10000000-0000-0000-0000-000000000005', 'ELECTRICAL', 'Electrical Infrastructure',",
                "('10000000-0000-0000-0000-000000000006', 'COMMUNITY_BUILDINGS', 'Community Buildings',"
        );

        assertEquals(6, legacyRows.size());
        legacyRows.forEach(row -> {
            assertTrue(v5.contains(row), "V5 legacy seed missing: " + row);
            assertFalse(v10.contains(row), "V10 must not redefine legacy seed: " + row);
        });
    }

    @Test
    @DisplayName("C017 and C018 remain distinct and reference D017 and D018")
    void womenAndChildCategoriesRemainSeparate() throws Exception {
        List<String> rows = sqlRows(migration(), "INSERT INTO grievance_category_registry(", "C");

        assertEquals(List.of("C017", "Women and Child Welfare", "Women safety / harassment concern", "D017", "1",
                        "TRUE", "TRUE", "CRITICAL", "FALSE",
                        "District Women Support Cell - Duty Officer (Demo)",
                        "Mandatory human review; never auto-close.", "HACKFUSION_V1"),
                parseSqlValues(rows.get(16)));
        assertEquals(List.of("C018", "Women and Child Welfare", "Child safety / protection concern", "D018", "1",
                        "TRUE", "TRUE", "CRITICAL", "FALSE",
                        "District Child Protection Unit - Duty Officer (Demo)",
                        "Mandatory human review; never auto-close.", "HACKFUSION_V1"),
                parseSqlValues(rows.get(17)));
    }

    @Test
    @DisplayName("Five sensitive categories require identity hiding and disallow auto-resolution")
    void sensitiveCategoryPoliciesRemainSafe() throws Exception {
        List<List<String>> csvRows = readCsv("ai-service/data/grievance_category_master.csv");
        List<String> sensitiveIds = csvRows.stream()
                .filter(row -> Boolean.parseBoolean(row.get(7)))
                .map(row -> row.get(0))
                .toList();

        assertEquals(Set.of("C010", "C017", "C018", "C026", "C030"), Set.copyOf(sensitiveIds));
        List<String> categoryRows = sqlRows(migration(), "INSERT INTO grievance_category_registry(", "C");
        for (List<String> csv : csvRows) {
            if (!Boolean.parseBoolean(csv.get(7))) {
                continue;
            }
            List<String> actual = categoryRows.stream()
                    .filter(row -> row.startsWith("('" + csv.get(0) + "',"))
                    .map(this::parseSqlValues)
                    .findFirst()
                    .orElseThrow();
            assertEquals("TRUE", actual.get(5), csv.get(0) + " sensitive flag");
            assertEquals("TRUE", actual.get(6), csv.get(0) + " identity-hiding flag");
            assertEquals("FALSE", actual.get(8), csv.get(0) + " auto-resolution flag");
        }
    }

    @Test
    @DisplayName("V10 declares registry constraints, index, and strict department conflict validation")
    void constraintsAndConflictValidationArePresent() throws Exception {
        String sql = migration();
        for (String definition : List.of(
                "category_id VARCHAR(4) PRIMARY KEY",
                "category_name VARCHAR(128) NOT NULL",
                "subcategory VARCHAR(255) NOT NULL",
                "department_code VARCHAR(64) NOT NULL REFERENCES departments(code)",
                "sla_days INT NOT NULL CHECK(sla_days>0)",
                "sensitive BOOLEAN NOT NULL",
                "identity_hiding BOOLEAN NOT NULL",
                "default_priority VARCHAR(24) NOT NULL",
                "auto_resolution_allowed BOOLEAN NOT NULL",
                "default_assignee VARCHAR(128)",
                "policy_note TEXT",
                "dataset_version VARCHAR(32) NOT NULL",
                "active BOOLEAN NOT NULL DEFAULT TRUE",
                "created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP",
                "UNIQUE(category_name,subcategory)",
                "ON grievance_category_registry(department_code,active)",
                "existing_name IS DISTINCT FROM expected.name",
                "existing_description IS DISTINCT FROM expected.description",
                "existing_active IS DISTINCT FROM TRUE",
                "RAISE EXCEPTION",
                "ON CONFLICT(code) DO NOTHING")) {
            assertTrue(sql.contains(definition), "Missing migration definition: " + definition);
        }
    }
}