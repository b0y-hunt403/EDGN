import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../common/jwt-auth.guard";
import {
  AssignSupportTicketDto,
  CreateSupportTicketDto,
  SupportAccessGrantDto,
  SupportCommentDto,
  SupportTicketQueryDto,
  TransitionSupportTicketDto,
  UnlockAccountSupportDto,
} from "./support.dto";
import { SupportService } from "./support.service";

@Controller("api/v1/support")
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("dashboard")
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.support.dashboard(request.user!);
  }

  @Get("officers")
  officers(@Req() request: AuthenticatedRequest) {
    return this.support.listSupportOfficers(request.user!);
  }

  @Get("onboarding")
  onboarding(
    @Req() request: AuthenticatedRequest,
    @Query("search") search?: string,
  ) {
    return this.support.listOnboardingAssistance(request.user!, search);
  }

  @Get("accounts")
  accounts(
    @Req() request: AuthenticatedRequest,
    @Query("search") search?: string,
  ) {
    return this.support.listAccountAssistance(request.user!, search);
  }

  @Post("accounts/:userId/unlock")
  unlockAccount(
    @Req() request: AuthenticatedRequest,
    @Param("userId") userId: string,
    @Body() body: UnlockAccountSupportDto,
  ) {
    return this.support.unlockAccount(
      request.user!,
      userId,
      body,
      this.correlationId(request),
    );
  }

  @Get("integrations")
  integrations(@Req() request: AuthenticatedRequest) {
    return this.support.listIntegrationHealth(request.user!);
  }

  @Get("tickets/:id/access-grants")
  listAccessGrants(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.support.listAccessGrants(request.user!, id);
  }

  @Post("tickets/:id/access-grants")
  requestAccessGrant(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: SupportAccessGrantDto,
  ) {
    return this.support.createAccessGrant(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("access-grants/:grantId/revoke")
  revokeAccessGrant(
    @Req() request: AuthenticatedRequest,
    @Param("grantId") grantId: string,
  ) {
    return this.support.revokeAccessGrant(
      request.user!,
      grantId,
      this.correlationId(request),
    );
  }

  @Get("tickets")
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: SupportTicketQueryDto,
  ) {
    return this.support.listTickets(request.user!, query);
  }

  @Post("tickets")
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateSupportTicketDto,
  ) {
    return this.support.createTicket(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Get("tickets/:id")
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.support.getTicket(request.user!, id);
  }

  @Post("tickets/:id/assign")
  assign(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AssignSupportTicketDto,
  ) {
    return this.support.assignTicket(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("tickets/:id/transition")
  transition(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: TransitionSupportTicketDto,
  ) {
    return this.support.transition(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("tickets/:id/comments")
  comment(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: SupportCommentDto,
  ) {
    return this.support.comment(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }
}
