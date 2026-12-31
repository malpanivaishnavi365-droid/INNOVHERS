package com.nirikshan.controller;

import com.nirikshan.client.circuitbreaker.AiServiceCircuitBreaker;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HealthControllerTest {

    @Test
    void readyReturns503WhenDatabaseIsDown() throws Exception {
        DataSource ds = mock(DataSource.class);
        when(ds.getConnection()).thenThrow(new SQLException("DB offline"));

        HealthController controller = new HealthController(new AiServiceCircuitBreaker(3, 10000), ds);
        var res = controller.checkReadiness();

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(res.getBody()).containsEntry("status", "DOWN").containsEntry("database", "DOWN");
    }

    @Test
    void readyReturns200ReadyWhenDbUpAndCircuitClosed() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);

        HealthController controller = new HealthController(new AiServiceCircuitBreaker(3, 10000), ds);
        var res = controller.checkReadiness();

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("status", "READY")
                .containsEntry("database", "UP")
                .containsEntry("aiService", "AVAILABLE");
    }

    @Test
    void readyReturns200DegradedWhenDbUpAndAiCircuitOpen() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);

        AiServiceCircuitBreaker cb = new AiServiceCircuitBreaker(1, 60000);
        cb.recordFailure(new RuntimeException("AI timeout"), null);

        HealthController controller = new HealthController(cb, ds);
        var res = controller.checkReadiness();

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> body = res.getBody();
        assertThat(body).containsEntry("status", "DEGRADED")
                .containsEntry("database", "UP")
                .containsEntry("aiService", "DEGRADED");
    }
}
