# ---------------------------------------------------------------------------
# NGELP backend image - multi-stage build.
# Runs as a non-root user on a JRE base image.
# ---------------------------------------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build

COPY pom.xml .
RUN mvn -B -q dependency:go-offline

COPY src ./src
RUN mvn -B -q clean package -DskipTests

FROM eclipse-temurin:21-jre-jammy AS runtime

RUN groupadd --system ngelp && useradd --system --gid ngelp --home /app ngelp \
    && mkdir -p /var/lib/ngelp/documents && chown -R ngelp:ngelp /app /var/lib/ngelp

WORKDIR /app
COPY --from=build /build/target/ngelp-backend.jar /app/ngelp-backend.jar

USER ngelp
EXPOSE 8080

ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseContainerSupport -Djava.security.egd=file:/dev/urandom"

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["sh", "-c", "wget -qO- http://localhost:8080/actuator/health/readiness || exit 1"]

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/ngelp-backend.jar"]