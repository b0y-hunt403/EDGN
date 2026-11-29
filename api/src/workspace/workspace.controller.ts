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
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from "../common/jwt-auth.guard";
import { Roles, RolesGuard } from "../common/roles.guard";
import {
  CreateApplicationDto,
  CreateClaimDto,
  CreateLifecycleRequestDto,
  IssueGuaranteeDto,
  TransitionApplicationDto,
  UpdateClaimStatusDto,
} from "./workspace.dto";
import { WorkspaceService } from "./workspace.service";

@Controller("api/v1/public")
export class PublicVerificationController {
  constructor(private readonly workspace: WorkspaceService) {}

  /** Unauthenticated, privacy-safe public guarantee verification (SRS 4.7). */
  @Get("verification/:reference")
  verify(@Param("reference") reference: string) {
    return this.workspace.verifyPublic(reference);
  }
}

@Controller("api/v1")
@UseGuards(JwtAuthGuard)
export class WorkspaceController {
  constructor(private readonly workspace: WorkspaceService) {}

  @Post("applications")
  @UseGuards(RolesGuard)
  @Roles(
    "APPLICANT",
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "PLATFORM_OPERATOR",
  )
  createApplication(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateApplicationDto,
  ) {
    return this.workspace.createApplication(request.user!, body);
  }

  @Get("applications")
  listApplications(@Req() request: AuthenticatedRequest) {
    return this.workspace.listApplications(request.user!);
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
    "PLATFORM_OPERATOR",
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
    );
  }

  @Post("guarantees/issue")
  @UseGuards(RolesGuard)
  @Roles(
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "PLATFORM_OPERATOR",
  )
  issueGuarantee(
    @Req() request: AuthenticatedRequest,
    @Body() body: IssueGuaranteeDto,
  ) {
    return this.workspace.issueGuarantee(
      request.user!,
      body.applicationId,
      body.reason,
    );
  }

  @Get("guarantees")
  listGuarantees(@Req() request: AuthenticatedRequest) {
    return this.workspace.listGuarantees(request.user!);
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

  @Post("claims")
  @UseGuards(RolesGuard)
  @Roles(
    "BENEFICIARY_OFFICER",
    "BENEFICIARY",
    "APPLICANT",
    "PLATFORM_OPERATOR",
  )
  createClaim(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateClaimDto,
  ) {
    return this.workspace.createClaim(request.user!, body);
  }

  @Patch("claims/:id/status")
  @UseGuards(RolesGuard)
  @Roles(
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "PLATFORM_OPERATOR",
  )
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
    );
  }

  @Get("claims")
  listClaims(@Req() request: AuthenticatedRequest) {
    return this.workspace.listClaims(request.user!);
  }

  @Get("audit/events")
  listAuditEvents(@Req() request: AuthenticatedRequest) {
    return this.workspace.listAuditEvents(request.user!);
  }

  @Get("dashboard/summary")
  summary(@Req() request: AuthenticatedRequest) {
    return this.workspace.dashboardSummary(request.user!);
  }
}
