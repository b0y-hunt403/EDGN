package et.nlt.ngelp.testsupport;

import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Real PostgreSQL integration-test base.
 *
 * <p>Tests run against a genuine PostgreSQL instance so that Flyway migrations, database
 * constraints, triggers (audit immutability, separation of duties, product-version immutability) and
 * tenant indexes are genuinely exercised rather than approximated by an in-memory substitute.
 *
 * <p>The container is started once for the whole test JVM and deliberately not registered with the
 * Testcontainers JUnit extension: a shared static field annotated with {@code @Container} would be
 * stopped by the extension when the first test class finishes, breaking every later class.
 * Ryuk still reaps the container when the JVM exits.
 */
@Import({ NgelpTestFixtures.class })
public abstract class PostgresIntegrationTest {

    private static final PostgreSQLContainer<?> POSTGRES = startPostgres();

    private static PostgreSQLContainer<?> startPostgres() {
        PostgreSQLContainer<?> container = new PostgreSQLContainer<>("postgres:16-alpine")
                .withDatabaseName("ngelp_test")
                .withUsername("ngelp")
                .withPassword("ngelp")
                .withStartupTimeoutSeconds(120);
        container.start();
        Runtime.getRuntime().addShutdownHook(new Thread(container::stop));
        return container;
    }

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }
}