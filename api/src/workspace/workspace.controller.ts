import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AuditService } from "../common/audit.service";
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from "../common/jwt-auth.guard";
import { NotificationService } from "../common/notification.service";
import { Roles, RolesGuard } from "../common/roles.guard";
import {
  ClaimSettlementDto,
  CollateralDto,
  CreateApplicationDto,
  CreateClaimDto,
  CreateDisputeDto,
  CreateLifecycleRequestDto,
  DischargeGuaranteeDto,
  DisputeDecisionDto,
  DisputeEvidenceDto,
  DisputeMessageDto,
  IssueGuaranteeDto,
  LifecycleDecisionDto,
  TransitionApplicationDto,
  UpdateClaimStatusDto,
} from "./workspace.dto";
import { WorkspaceService } from "./workspace.service";

@Controller("api/v1/public")
export class PublicVerificationController {
  constructor(private readonly workspace: WorkspaceService) {}

  /** Unauthenticated, privacy-safe public guarantee verification (SRS 4.7). */
  @Get("verification/:reference")
  verify(@Param("reference") reference: string, @Req() req: Request) {
    return this.workspace.verifyPublic(reference, req.ip);
  }
}

@Controller("api/v1")
@UseGuards(JwtAuthGuard)
export class WorkspaceController {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  @Get("products")
  listProducts() {
    return this.workspace.listProducts();
  }

  @Post("applications")
  @UseGuards(RolesGuard)
  @Roles(
    "APPLICANT",
    "ISSUER_MAKER",
    "INSTITUTION_ADMIN",
  )
  createApplication(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateApplicationDto,
  ) {
    const idem = request.headers["idempotency-key"];
    return this.workspace.createApplication(
      request.user!,
      body,
      typeof idem === "string" ? idem : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("applications")
  listApplications(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("search") search?: string,
    @Query("guaranteeType") guaranteeType?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.workspace.listApplications(request.user!, {
      status,
      search,
      guaranteeType,
      page: page ? Number(page) : 0,
      size: size ? Number(size) : 50,
    });
  }

  @Get("applications/:id")
  getApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.workspace.getApplication(request.user!, id);
  }

  @Post("applications/:id/transition")
  @UseGuards(RolesGuard)
  @Roles(
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "APPLICANT",
  )
  transitionApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: TransitionApplicationDto,
  ) {
    return this.workspace.transitionApplication(
      request.user!,
      id,
      body.targetStatus,
      body.reason,
      body.issuerDecisionReference,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/collateral")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER", "ISSUER_CHECKER", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "INSTITUTION_ADMIN")
  recordCollateral(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CollateralDto,
  ) {
    return this.workspace.recordCollateral(request.user!, id, body);
  }

  @Post("guarantees/issue")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY")
  issueGuarantee(
    @Req() request: AuthenticatedRequest,
    @Body() body: IssueGuaranteeDto,
  ) {
    const idem = request.headers["idempotency-key"];
    return this.workspace.issueGuarantee(
      request.user!,
      body,
      typeof idem === "string" ? idem : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("guarantees")
  listGuarantees(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("guaranteeType") guaranteeType?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.workspace.listGuarantees(request.user!, {
      status,
      guaranteeType,
      search,
      page: page ? Number(page) : 0,
      size: size ? Number(size) : 50,
    });
  }

  @Get("guarantees/:id")
  getGuarantee(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.workspace.getGuarantee(request.user!, id);
  }

  @Post("guarantees/:id/lifecycle-requests")
  createLifecycleRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateLifecycleRequestDto,
  ) {
    return this.workspace.createLifecycleRequest(request.user!, id, body);
  }

  @Get("lifecycle-requests")
  listLifecycleRequests(@Req() request: AuthenticatedRequest) {
    return this.workspace.listLifecycleRequests(request.user!);
  }

  @Post("lifecycle-requests/:id/decision")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_CHECKER", "ISSUER_APPROVER", "ISSUER_SIGNATORY")
  decideLifecycleRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LifecycleDecisionDto,
  ) {
    return this.workspace.decideLifecycleRequest(request.user!, id, body);
  }

  @Post("guarantees/:id/discharge")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY")
  dischargeGuarantee(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DischargeGuaranteeDto,
  ) {
    return this.workspace.dischargeGuarantee(request.user!, id, body);
  }

  @Post("claims")
  @UseGuards(RolesGuard)
  @Roles("BENEFICIARY_OFFICER", "BENEFICIARY")
  createClaim(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateClaimDto,
  ) {
    return this.workspace.createClaim(request.user!, body);
  }

  @Patch("claims/:id/status")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER", "ISSUER_CHECKER", "ISSUER_APPROVER", "ISSUER_SIGNATORY", "INSTITUTION_ADMIN")
  updateClaimStatus(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateClaimStatusDto,
  ) {
    return this.workspace.updateClaimStatus(
      request.user!,
      id,
      body.status,
      body.reason,
      body.approvedAmount,
    );
  }

  @Post("claims/:id/settlement")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY")
  recordClaimSettlement(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: ClaimSettlementDto,
  ) {
    return this.workspace.recordClaimSettlement(request.user!, id, body);
  }

  @Get("claims")
  listClaims(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return this.workspace.listClaims(request.user!, { status, search });
  }

  @Get("claims/:id")
  getClaim(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.workspace.getClaim(request.user!, id);
  }

  @Get("disputes")
  listDisputes(@Req() request: AuthenticatedRequest) {
    return this.workspace.listDisputes(request.user!);
  }

  @Get("disputes/:id")
  getDispute(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.workspace.getDispute(request.user!, id);
  }

  @Post("disputes")
  createDispute(@Req() request: AuthenticatedRequest, @Body() body: CreateDisputeDto) {
    return this.workspace.createDispute(request.user!, body);
  }

  @Post("disputes/:id/messages")
  addDisputeMessage(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeMessageDto,
  ) {
    return this.workspace.addDisputeMessage(request.user!, id, body);
  }

  @Post("disputes/:id/evidence")
  addDisputeEvidence(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeEvidenceDto,
  ) {
    return this.workspace.addDisputeEvidence(request.user!, id, body);
  }

  @Post("disputes/:id/decision")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "ISSUER_APPROVER", "INSTITUTION_ADMIN")
  decideDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeDecisionDto,
  ) {
    return this.workspace.decideDispute(request.user!, id, body);
  }

  @Get("notifications")
  listNotifications(@Req() request: AuthenticatedRequest) {
    return this.notifications.listForUser(
      request.user!.sub,
      request.user!.institutionId,
      request.user!.role,
    );
  }

  @Patch("notifications/:id/read")
  markNotificationRead(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.notifications.markRead(id, request.user!.sub, request.user!.institutionId);
  }

  @Post("notifications/read-all")
  markAllNotificationsRead(@Req() request: AuthenticatedRequest) {
    return this.notifications.markAllRead(request.user!.sub, request.user!.institutionId);
  }

  @Get("audit/events")
  listAuditEvents(
    @Req() request: AuthenticatedRequest,
    @Query("action") action?: string,
    @Query("search") search?: string,
  ) {
    return this.workspace.listAuditEvents(request.user!, { action, search });
  }

  @Get("audit/integrity")
  @UseGuards(RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR", "PLATFORM_AUDITOR")
  auditIntegrity() {
    return this.audit.verifyIntegrity();
  }

  @Get("dashboard/summary")
  summary(@Req() request: AuthenticatedRequest) {
    return this.workspace.dashboardSummary(request.user!);
  }

  @Get("reports/guarantees/export.csv")
  async exportCsv(@Req() request: AuthenticatedRequest, @Res() res: Response) {
    const csv = await this.workspace.exportGuaranteesCsv(request.user!);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ngelp-guarantees.csv"');
    res.send(csv);
  }
}
