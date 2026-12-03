import {
  BadRequestException,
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
import { IssuanceRegistryService } from "./issuance-registry.service";
import { WorkflowService } from "./workflow.service";
import {
  AcceptTermsDto,
  AcknowledgeReceiptDto,
  AssignApplicationDto,
  ClaimSettlementDto,
  CollateralDto,
  CreateApplicationDto,
  CreateClaimDto,
  CreateDisputeDto,
  CreateLifecycleRequestDto,
  DischargeGuaranteeDto,
  DisputeAssignmentDto,
  DisputeClosureDto,
  DisputeCourtReferralDto,
  DisputeDecisionDto,
  DisputeEscalationDto,
  DisputeEvidenceDto,
  DisputeInternalNoteDto,
  DisputeMessageDto,
  DisputeResponseDto,
  DisputeTransitionDto,
  IssuanceConfirmationDto,
  IssueGuaranteeDto,
  LifecycleDecisionDto,
  RespondInfoDto,
  TransitionApplicationDto,
  UpdateClaimStatusDto,
  UpdateDraftApplicationDto,
  WithdrawApplicationDto,
  WorkflowActionDto,
} from "./workspace.dto";
import { WorkspaceService } from "./workspace.service";

@Controller("api/v1/public")
export class PublicVerificationController {
  constructor(private readonly workspace: WorkspaceService) {}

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
    private readonly workflow: WorkflowService,
    private readonly issuanceRegistry: IssuanceRegistryService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  @Get("products")
  listProducts() {
    return this.workspace.listProducts();
  }

  @Post("applications")
  @UseGuards(RolesGuard)
  @Roles("APPLICANT", "ISSUER_MAKER", "INSTITUTION_ADMIN")
  createApplication(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateApplicationDto,
  ) {
    const idem = request.headers["idempotency-key"];
    return this.workflow.createApplication(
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

  @Patch("applications/:id")
  @UseGuards(RolesGuard)
  @Roles("APPLICANT")
  updateDraftApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateDraftApplicationDto,
  ) {
    return this.workflow.updateDraft(request.user!, id, body);
  }

  @Post("applications/:id/submit")
  @UseGuards(RolesGuard)
  @Roles("APPLICANT")
  submitDraftApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.workflow.submitDraft(
      request.user!,
      id,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/withdraw")
  @UseGuards(RolesGuard)
  @Roles("APPLICANT")
  withdrawApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WithdrawApplicationDto,
  ) {
    return this.workflow.withdraw(
      request.user!,
      id,
      body.reason,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/respond-info")
  @UseGuards(RolesGuard)
  @Roles("APPLICANT")
  respondToInfoRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: RespondInfoDto,
  ) {
    const responseText = body.response || body.message || body.note || body.reason || "";
    return this.workflow.respondToInfoRequest(
      request.user!,
      id,
      responseText,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("applications/:id/events")
  getApplicationEvents(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.workflow.getApplicationEvents(request.user!, id);
  }

  @Get("issuer/inbox")
  @UseGuards(RolesGuard)
  @Roles(
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "BRANCH_MANAGER",
    "PLATFORM_OPERATOR",
    "REGULATOR",
  )
  listIssuerInbox(
    @Req() request: AuthenticatedRequest,
    @Query("queue") queue?: string,
    @Query("status") status?: string,
    @Query("productCode") productCode?: string,
    @Query("search") search?: string,
    @Query("branchId") branchId?: string,
    @Query("assignedToMe") assignedToMe?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.workflow.listIssuerInbox(request.user!, {
      queue,
      status,
      productCode,
      search,
      branchId,
      assignedToMe: assignedToMe === "true",
      page: page ? Number(page) : 0,
      size: size ? Number(size) : 50,
    });
  }

  @Post("applications/:id/assign")
  @UseGuards(RolesGuard)
  @Roles(
    "INSTITUTION_ADMIN",
    "BRANCH_MANAGER",
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
  )
  assignApplication(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AssignApplicationDto,
  ) {
    return this.workflow.assignApplication(
      request.user!,
      id,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/maker/start-review")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER")
  makerStartReview(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.makerAction(
      request.user!,
      id,
      "START_REVIEW",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/maker/save-review")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER")
  makerSaveReview(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.makerAction(
      request.user!,
      id,
      "SAVE_REVIEW",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/maker/request-info")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER")
  makerRequestInfo(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.makerAction(
      request.user!,
      id,
      "REQUEST_INFO",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/maker/submit-to-checker")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_MAKER")
  makerSubmitToChecker(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.makerAction(
      request.user!,
      id,
      "SUBMIT_TO_CHECKER",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/checker/start-review")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_CHECKER")
  checkerStartReview(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.checkerAction(
      request.user!,
      id,
      "START_REVIEW",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/checker/return-to-maker")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_CHECKER")
  checkerReturnToMaker(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.checkerAction(
      request.user!,
      id,
      "RETURN_TO_MAKER",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/checker/submit-to-approver")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_CHECKER")
  checkerSubmitToApprover(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.checkerAction(
      request.user!,
      id,
      "SUBMIT_TO_APPROVER",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/approver/start-review")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY", "BRANCH_MANAGER", "ISSUER_CHECKER", "ISSUER_MAKER")
  approverStartReview(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.approverAction(
      request.user!,
      id,
      "START_REVIEW",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/approver/approve")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY", "BRANCH_MANAGER", "ISSUER_CHECKER", "ISSUER_MAKER")
  approverApprove(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.approverAction(
      request.user!,
      id,
      "APPROVE",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/approver/reject")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY", "BRANCH_MANAGER", "ISSUER_CHECKER", "ISSUER_MAKER")
  approverReject(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.approverAction(
      request.user!,
      id,
      "REJECT",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("applications/:id/approver/return")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY", "BRANCH_MANAGER", "ISSUER_CHECKER", "ISSUER_MAKER")
  approverReturn(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: WorkflowActionDto,
  ) {
    return this.workflow.approverAction(
      request.user!,
      id,
      "RETURN",
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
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

  @Post("issuance/confirmations")
  @UseGuards(RolesGuard)
  @Roles("INTEGRATION_SERVICE", "ISSUER_APPROVER", "ISSUER_SIGNATORY")
  confirmIssuance(
    @Req() request: AuthenticatedRequest,
    @Body() body: IssuanceConfirmationDto,
  ) {
    const idem = request.headers["idempotency-key"];
    return this.issuanceRegistry.confirmIssuanceAndRegister(
      request.user!,
      body,
      typeof idem === "string" ? idem : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("guarantees/confirm-issuance")
  @UseGuards(RolesGuard)
  @Roles("INTEGRATION_SERVICE", "ISSUER_APPROVER", "ISSUER_SIGNATORY")
  confirmIssuanceAlias(
    @Req() request: AuthenticatedRequest,
    @Body() body: IssuanceConfirmationDto,
  ) {
    const idem = request.headers["idempotency-key"];
    return this.issuanceRegistry.confirmIssuanceAndRegister(
      request.user!,
      body,
      typeof idem === "string" ? idem : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("issuance/confirmations")
  @UseGuards(RolesGuard)
  @Roles(
    "ISSUER_MAKER",
    "ISSUER_CHECKER",
    "ISSUER_APPROVER",
    "ISSUER_SIGNATORY",
    "INSTITUTION_ADMIN",
    "PLATFORM_OPERATOR",
    "REGULATOR",
  )
  listIssuanceConfirmations(@Req() request: AuthenticatedRequest) {
    return this.issuanceRegistry.listIssuanceConfirmations(request.user!);
  }

  @Post("guarantees/issue")
  @UseGuards(RolesGuard)
  @Roles("ISSUER_APPROVER", "ISSUER_SIGNATORY")
  async issueGuarantee(
    @Req() request: AuthenticatedRequest,
    @Body() body: IssueGuaranteeDto,
  ) {
    if (
      !body.issuerGuaranteeNumber ||
      !body.issuerConfirmationReference ||
      !body.documentDigest ||
      !body.effectiveDate ||
      !body.expiryDate
    ) {
      throw new BadRequestException({
        code: "ISSUANCE_CONFIRMATION_REQUIRED",
        detail:
          "Direct unconfirmed guarantee issuance is disabled. Submit an authenticated issuer confirmation with issuerGuaranteeNumber, issuerConfirmationReference, documentDigest, effectiveDate, and expiryDate via POST /api/v1/issuance/confirmations.",
      });
    }
    const app = await this.workspace.getApplication(request.user!, body.applicationId);
    const idem = request.headers["idempotency-key"];
    return this.issuanceRegistry.confirmIssuanceAndRegister(
      request.user!,
      {
        applicationId: body.applicationId,
        issuerInstrumentRef: body.issuerGuaranteeNumber,
        confirmationId: body.issuerConfirmationReference,
        sourceChannel: "AUTHORIZED_MANUAL_EXCEPTION",
        amount: app.amount,
        currency: app.currency,
        effectiveDate: body.effectiveDate,
        expiryDate: body.expiryDate,
        signedDocumentId: body.signedDocumentId,
        documentDigest: body.documentDigest,
        signatureEvidence: body.signatureEvidence ?? {
          algorithm: "RSA-SHA256-ISSUER",
          signerIdentity: request.user!.email,
          signatureValid: true,
        },
        reason: body.reason,
      },
      typeof idem === "string" ? idem : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("beneficiary/guarantees")
  @UseGuards(RolesGuard)
  @Roles("BENEFICIARY_OFFICER", "BENEFICIARY", "PLATFORM_OPERATOR", "REGULATOR")
  listBeneficiaryGuarantees(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return this.issuanceRegistry.listBeneficiaryGuarantees(request.user!, { status, search });
  }

  @Get("guarantees")
  listGuarantees(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("guaranteeType") guaranteeType?: string,
    @Query("productCode") productCode?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("sortBy") sortBy?: string,
    @Query("sortDir") sortDir?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.workspace.listGuarantees(request.user!, {
      status,
      guaranteeType,
      productCode,
      from,
      to,
      sortBy,
      sortDir,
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

  @Get("guarantees/:id/versions")
  getGuaranteeVersions(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.issuanceRegistry.getGuaranteeVersions(request.user!, id);
  }

  @Get("guarantees/:id/history")
  getGuaranteeHistory(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.issuanceRegistry.getGuaranteeHistory(request.user!, id);
  }

  @Get("guarantees/:id/verify")
  verifyGuaranteeAuthenticated(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.issuanceRegistry.verifyAuthenticated(request.user!, id, request.ip);
  }

  @Post("guarantees/:id/acknowledge-receipt")
  @UseGuards(RolesGuard)
  @Roles("BENEFICIARY_OFFICER", "BENEFICIARY")
  acknowledgeReceipt(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AcknowledgeReceiptDto,
  ) {
    return this.issuanceRegistry.acknowledgeReceipt(request.user!, id, body);
  }

  @Post("guarantees/:id/accept-terms")
  @UseGuards(RolesGuard)
  @Roles("BENEFICIARY_OFFICER", "BENEFICIARY")
  acceptTerms(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AcceptTermsDto,
  ) {
    return this.issuanceRegistry.acceptTerms(request.user!, id, body);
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
    @Query("productCode") productCode?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("search") search?: string,
    @Query("sortBy") sortBy?: string,
    @Query("sortDir") sortDir?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.workspace.listClaims(request.user!, {
      status,
      productCode,
      from,
      to,
      search,
      sortBy,
      sortDir,
      page: page ? Number(page) : 0,
      size: size ? Number(size) : 50,
    });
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

  @Post("disputes/:id/transitions")
  transitionDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeTransitionDto,
  ) {
    return this.workspace.transitionDispute(request.user!, id, body);
  }

  @Post("disputes/:id/assignment")
  assignDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeAssignmentDto,
  ) {
    return this.workspace.assignDispute(request.user!, id, body);
  }

  @Post("disputes/:id/response")
  respondToDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeResponseDto,
  ) {
    return this.workspace.respondToDispute(request.user!, id, body);
  }

  @Post("disputes/:id/escalation")
  escalateDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeEscalationDto,
  ) {
    return this.workspace.escalateDispute(request.user!, id, body);
  }

  @Post("disputes/:id/internal-notes")
  addDisputeInternalNote(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeInternalNoteDto,
  ) {
    return this.workspace.addDisputeInternalNote(request.user!, id, body);
  }

  @Post("disputes/:id/closure")
  closeDispute(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeClosureDto,
  ) {
    return this.workspace.closeDispute(request.user!, id, body);
  }

  @Post("disputes/:id/referral")
  referDisputeToCourt(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: DisputeCourtReferralDto,
  ) {
    return this.workspace.referDisputeToCourt(request.user!, id, body);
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
    return this.workflow.reportingDashboard(request.user!);
  }

  @Get("reports/dashboard")
  reportsDashboard(@Req() request: AuthenticatedRequest) {
    return this.workflow.reportingDashboard(request.user!);
  }

  @Get("reports/portfolio")
  reportsPortfolio(
    @Req() request: AuthenticatedRequest,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.workflow.reportingPortfolio(request.user!, from, to);
  }

  @Get("reports/expiring")
  reportsExpiring(
    @Req() request: AuthenticatedRequest,
    @Query("withinDays") withinDays?: string,
  ) {
    return this.workflow.reportingExpiring(
      request.user!,
      withinDays ? Number(withinDays) : 30,
    );
  }

  @Get("reports/guarantees/export.csv")
  async exportCsv(@Req() request: AuthenticatedRequest, @Res() res: Response) {
    const csv = await this.workspace.exportGuaranteesCsv(request.user!);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ngelp-guarantees.csv"');
    res.send(csv);
  }
}
