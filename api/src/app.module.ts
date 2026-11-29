import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "./auth/auth.module";
import { DatabaseModule } from "./database";
import { HealthController } from "./health.controller";
import { InstitutionsModule } from "./institutions/institutions.module";
import { WorkspaceModule } from "./workspace/workspace.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        signOptions: { expiresIn: "8h" },
      }),
    }),
    DatabaseModule,
    AuthModule,
    InstitutionsModule,
    WorkspaceModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
