package et.nlt.ngelp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * NGELP - National Guarantee Exchange and Lifecycle Platform.
 *
 * <p>Modular monolith. Each business responsibility lives in its own package under
 * {@code et.nlt.ngelp.modules} and communicates through explicit application services and
 * domain events, never through direct cross-module table writes.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class NgelpApplication {

    public static void main(String[] args) {
        SpringApplication.run(NgelpApplication.class, args);
    }
}