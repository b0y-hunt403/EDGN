import { Global, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "./auth/auth.module";
import { BanksModule } from "./banks/banks.module";
import { AuditService } from "./common/audit.service";
import { NotificationService } from "./common/notification.service";
import { RateLimitMiddleware } from "./common/rate-limit.middleware";
import { RequestLoggerMiddleware } from "./common/request-logger.middleware";
import { DatabaseModule } from "./database";
import { DocumentsModule } from "./documents/documents.module";
import { HealthController } from "./health.controller";
import { InstitutionsModule } from "./institutions/institutions.module";
import { IntegrationsModule } from "./integrations/integrations.module";
import { LegalModule } from "./legal/legal.module";
import { WorkspaceModule } from "./workspace/workspace.module";

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        signOptions: { expiresIn: "15m" },
      }),
    }),
    DatabaseModule,
    AuthModule,
    InstitutionsModule,
    WorkspaceModule,
    DocumentsModule,
    IntegrationsModule,
    BanksModule,
    LegalModule,
  ],
  controllers: [HealthController],
  providers: [AuditService, NotificationService],
  exports: [AuditService, NotificationService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggerMiddleware, RateLimitMiddleware).forRoutes("*");
  }
}
