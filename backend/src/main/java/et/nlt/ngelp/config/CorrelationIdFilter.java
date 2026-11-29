package et.nlt.ngelp.config;

import java.io.IOException;
import java.util.UUID;

import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import et.nlt.ngelp.common.util.CorrelationId;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Accepts an inbound {@code X-Correlation-ID} when present and otherwise generates one. The value is
 * written to the logging MDC and echoed on the response so operators can trace a request across the
 * frontend, gateway and backend (SRS 8.11).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String inbound = request.getHeader(CorrelationId.HEADER);
        String correlationId = inbound == null || inbound.isBlank() || inbound.length() > 128
                ? UUID.randomUUID().toString()
                : inbound.trim();
        CorrelationId.set(correlationId);
        MDC.put("correlationId", correlationId);
        response.setHeader(CorrelationId.HEADER, correlationId);
        try {
            chain.doFilter(request, response);
        } finally {
            MDC.remove("correlationId");
            CorrelationId.clear();
        }
    }
}