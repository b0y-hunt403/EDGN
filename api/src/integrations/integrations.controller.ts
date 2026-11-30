import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../common/jwt-auth.guard";
import { Roles, RolesGuard } from "../common/roles.guard";
import { IntegrationsService } from "./integrations.service";

@Controller("api/v1")
@UseGuards(JwtAuthGuard)
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get("integrations/configs")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR", "INSTITUTION_ADMIN")
  listConfigs(@Req() req: AuthenticatedRequest) {
    return this.integrations.listConfigs(req.user!);
  }

  @Post("integrations/configs")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN")
  upsertConfig(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      institutionId?: string;
      adapterType: string;
      providerName: string;
      mode: "NOT_CONFIGURED" | "SANDBOX" | "PRODUCTION";
      endpointUrl?: string;
      authType?: string;
      timeoutMs?: number;
      retryMax?: number;
    },
  ) {
    return this.integrations.upsertConfig(req.user!, body);
  }

  @Post("integrations/configs/:id/health-check")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN")
  healthCheck(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.integrations.healthCheck(
      req.user!,
      id,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("integrations/events")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR", "INSTITUTION_ADMIN")
  listEvents(@Req() req: AuthenticatedRequest) {
    return this.integrations.listEvents(req.user!);
  }

  @Get("reconciliations")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR", "INSTITUTION_ADMIN", "ISSUER_CHECKER", "ISSUER_APPROVER")
  listReconciliations(@Req() req: AuthenticatedRequest) {
    return this.integrations.listReconciliations(req.user!);
  }

  @Post("reconciliations/run")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN", "ISSUER_APPROVER")
  runReconciliation(
    @Req() req: AuthenticatedRequest,
    @Body() body: { guaranteeId?: string },
  ) {
    return this.integrations.runReconciliation(req.user!, body?.guaranteeId);
  }

  @Patch("reconciliations/:id/resolve")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN", "ISSUER_APPROVER")
  resolveReconciliation(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: { note: string },
  ) {
    return this.integrations.resolveReconciliation(req.user!, id, body.note || "Resolved");
  }

  @Get("api-clients")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR", "INSTITUTION_ADMIN")
  listApiClients(@Req() req: AuthenticatedRequest) {
    return this.integrations.listApiClients(req.user!);
  }

  @Post("api-clients")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN")
  createApiClient(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      institutionId?: string;
      name: string;
      scopes: string[];
      rateLimitRpm?: number;
    },
  ) {
    return this.integrations.createApiClient(req.user!, body);
  }

  @Patch("api-clients/:id/revoke")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "INSTITUTION_ADMIN")
  revokeApiClient(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.integrations.revokeApiClient(req.user!, id);
  }
}
