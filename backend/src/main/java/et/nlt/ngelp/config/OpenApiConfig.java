package et.nlt.ngelp.config;

import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;

/** OpenAPI 3 documentation for every published NGELP endpoint (SRS 6.8, 11.2). */
@Configuration
public class OpenApiConfig {

    @Bean
    OpenAPI ngelpOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("NGELP Platform API")
                        .version("1.0.0")
                        .description("""
                                National Guarantee Exchange and Lifecycle Platform REST API.

                                NGELP facilitates and records authorized issuer decisions. It does not underwrite,
                                issue guarantees, decide issuer claims, execute settlement or hold issuer funds.
                                Issuer core systems remain authoritative for underwriting, issued instruments and
                                financial settlement.
                                """)
                        .contact(new Contact().name("NEXT-LEVEL TECHNOLOGIES PLC"))
                        .license(new License().name("Proprietary - NGELP participation agreement")))
                .servers(List.of(new Server().url("/").description("Current host")))
                .components(new Components().addSecuritySchemes("bearerAuth", new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT")
                        .description("Keycloak-issued OIDC access token")))
                .addSecurityItem(new SecurityRequirement().addList("bearerAuth"));
    }
}