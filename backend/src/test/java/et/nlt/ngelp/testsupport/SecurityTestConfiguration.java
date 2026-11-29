package et.nlt.ngelp.testsupport;

import org.springframework.boot.test.util.TestPropertyValues;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Test-only beans. */
@Configuration
public class SecurityTestConfiguration {

    @Bean
    TestPropertyValues marker() {
        return TestPropertyValues.empty();
    }
}