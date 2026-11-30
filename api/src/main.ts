import "reflect-metadata";
import "dotenv/config";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { ApiExceptionFilter } from "./common/api-exception.filter";
import { logStructured } from "./common/request-logger.middleware";
import { validateEnv } from "./config/env";

async function bootstrap(): Promise<void> {
  const env = validateEnv();
  const app = await NestFactory.create(AppModule, {
    cors: false,
    logger: ["error", "warn"],
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    }),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());

  const isLocalDev = env.nodeEnv !== "production";
  const localLoopbackOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

  app.enableCors({
    origin: (
      requestOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (
        !requestOrigin ||
        env.corsOrigins.includes(requestOrigin) ||
        (isLocalDev && localLoopbackOrigin.test(requestOrigin))
      ) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Accept",
      "X-Correlation-ID",
      "Idempotency-Key",
    ],
    exposedHeaders: ["X-Correlation-ID"],
  });

  await app.listen(env.port, "0.0.0.0");
  logStructured("info", "server_started", {
    port: env.port,
    nodeEnv: env.nodeEnv,
    corsOrigins: env.corsOrigins,
  });
}

void bootstrap().catch((err) => {
  logStructured("error", "bootstrap_failed", {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
