import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../common/jwt-auth.guard";
import {
  AssignFraudAlertDto,
  FraudAlertQueryDto,
  RunFraudScreeningDto,
  TransitionFraudAlertDto,
  UpsertFraudRuleDto,
} from "./fraud.dto";
import { FraudService } from "./fraud.service";

@Controller("api/v1/fraud")
@UseGuards(JwtAuthGuard)
export class FraudController {
  constructor(private readonly fraud: FraudService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("dashboard")
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.fraud.dashboard(request.user!);
  }

  @Get("rules")
  listRules(@Req() request: AuthenticatedRequest) {
    return this.fraud.listRules(request.user!);
  }

  @Post("rules")
  upsertRule(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpsertFraudRuleDto,
  ) {
    return this.fraud.upsertRule(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Post("screen")
  screen(
    @Req() request: AuthenticatedRequest,
    @Body() body: RunFraudScreeningDto,
  ) {
    return this.fraud.screen(request.user!, body, this.correlationId(request));
  }

  @Get("alerts")
  listAlerts(
    @Req() request: AuthenticatedRequest,
    @Query() query: FraudAlertQueryDto,
  ) {
    return this.fraud.listAlerts(request.user!, query);
  }

  @Get("alerts/:id")
  getAlert(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.fraud.getAlert(request.user!, id);
  }

  @Post("alerts/:id/assign")
  assign(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AssignFraudAlertDto,
  ) {
    return this.fraud.assignAlert(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Patch("alerts/:id/status")
  transition(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: TransitionFraudAlertDto,
  ) {
    return this.fraud.transitionAlert(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }
}
