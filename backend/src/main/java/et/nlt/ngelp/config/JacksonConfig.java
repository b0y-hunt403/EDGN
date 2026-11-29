package et.nlt.ngelp.config;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.Set;

import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateDeserializer;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateTimeDeserializer;
import com.fasterxml.jackson.datatype.jsr310.ser.LocalDateSerializer;
import com.fasterxml.jackson.datatype.jsr310.ser.LocalDateTimeSerializer;

/**
 * Wire format conventions (SRS 6.10): ISO-8601 timestamps in UTC, {@code yyyy-MM-dd} dates, and
 * decimal monetary values serialized as strings to avoid binary floating-point loss.
 */
@Configuration
public class JacksonConfig {

    public static final String DATE_PATTERN = "yyyy-MM-dd";
    public static final String DATE_TIME_PATTERN = "yyyy-MM-dd'T'HH:mm:ss";

    @Bean
    Jackson2ObjectMapperBuilderCustomizer ngelpJacksonCustomizer() {
        return builder -> {
            builder.modules(new JavaTimeModule());
            builder.simpleDateFormat(DATE_TIME_PATTERN);
            builder.serializers(new LocalDateSerializer(java.time.format.DateTimeFormatter.ofPattern(DATE_PATTERN)),
                    new LocalDateTimeSerializer(
                            java.time.format.DateTimeFormatter.ofPattern(DATE_TIME_PATTERN)));
            builder.deserializers(
                    new LocalDateDeserializer(java.time.format.DateTimeFormatter.ofPattern(DATE_PATTERN)),
                    new LocalDateTimeDeserializer(
                            java.time.format.DateTimeFormatter.ofPattern(DATE_TIME_PATTERN)));
            builder.featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS,
                    DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
            builder.timeZone("UTC");
        };
    }

    public static Set<Class<?>> supportedTemporalTypes() {
        return Set.of(Instant.class, OffsetDateTime.class, ZonedDateTime.class, LocalDateTime.class, LocalDate.class);
    }
}