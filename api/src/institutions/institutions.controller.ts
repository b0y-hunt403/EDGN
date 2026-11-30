import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from "../common/jwt-auth.guard";
import { Roles, RolesGuard } from "../common/roles.guard";
import {
  ActivateProductDto,
  AssignBranchMemberDto,
  AssignUserRoleDto,
  ChangeInstitutionStatusDto,
  CreateApprovalMatrixDto,
  CreateBranchDto,
  CreateDelegationDto,
  CreateInstitutionDto,
  CreateInstitutionUserDto,
  CreateSlaRuleDto,
  InviteInstitutionUserDto,
  OnboardingTransitionDto,
  PlatformOnboardInstitutionDto,
  UpdateBranchDto,
  UpdateInstitutionProfileDto,
  UpdateInstitutionUserDto,
} from "./create-institution.dto";
import { InstitutionsService } from "./institutions.service";

@Controller("api/v1/institutions")
export class InstitutionsController {
  constructor(private readonly institutions: InstitutionsService) {}

  /** Public self-service registration. Always created PENDING_VERIFICATION / PENDING_REVIEW. */
  @Post()
  register(@Body() body: CreateInstitutionDto, @Req() req: Request) {
    return this.institutions.register(
      body,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  /** Platform Operator controlled institution onboarding creation. */
  @Post("onboard")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  onboardByOperator(
    @Body() body: PlatformOnboardInstitutionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.institutions.onboardByOperator(
      req.user!,
      body,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  /** Active issuing banks directory for authenticated workspace forms. */
  @Get("issuers")
  @UseGuards(JwtAuthGuard)
  listIssuers(@Query("productCode") productCode?: string) {
    return this.institutions.listActiveIssuers(productCode);
  }

  /** Active beneficiary directory for authenticated application forms. */
  @Get("beneficiaries")
  @UseGuards(JwtAuthGuard)
  listBeneficiaries() {
    return this.institutions.listActiveBeneficiaries();
  }

  @Get("my")
  @UseGuards(JwtAuthGuard)
  getMyInstitution(@Req() req: AuthenticatedRequest) {
    return this.institutions.getById(req.user!, req.user!.institutionId ?? "");
  }

  @Get("my/users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "BRANCH_MANAGER", "PLATFORM_OPERATOR", "REGULATOR")
  listMyUsers(@Req() req: AuthenticatedRequest) {
    return this.institutions.listInstitutionUsers(req.user!);
  }

  @Post("my/users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createMyUser(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateInstitutionUserDto,
  ) {
    return this.institutions.createInstitutionUser(req.user!, body);
  }

  @Patch("my/users/:userId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  updateMyUser(
    @Req() req: AuthenticatedRequest,
    @Param("userId") userId: string,
    @Body() body: UpdateInstitutionUserDto,
  ) {
    return this.institutions.updateInstitutionUser(req.user!, userId, body);
  }

  @Get("my/invitations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  listMyInvitations(@Req() req: AuthenticatedRequest) {
    return this.institutions.listInvitations(req.user!);
  }

  @Post("my/invitations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  inviteMyUser(
    @Req() req: AuthenticatedRequest,
    @Body() body: InviteInstitutionUserDto,
  ) {
    return this.institutions.inviteInstitutionUser(req.user!, undefined, body);
  }

  @Get("my/branches")
  @UseGuards(JwtAuthGuard)
  listMyBranches(@Req() req: AuthenticatedRequest) {
    return this.institutions.listBranches(req.user!);
  }

  @Post("my/branches")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createMyBranch(@Req() req: AuthenticatedRequest, @Body() body: CreateBranchDto) {
    return this.institutions.createBranch(req.user!, body);
  }

  @Get("my/delegations")
  @UseGuards(JwtAuthGuard)
  listMyDelegations(@Req() req: AuthenticatedRequest) {
    return this.institutions.listDelegations(req.user!);
  }

  @Post("my/delegations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "ISSUER_APPROVER")
  createMyDelegation(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateDelegationDto,
  ) {
    return this.institutions.createDelegation(req.user!, undefined, body);
  }

  @Get("my/approval-matrices")
  @UseGuards(JwtAuthGuard)
  listMyApprovalMatrices(@Req() req: AuthenticatedRequest) {
    return this.institutions.listApprovalMatrices(req.user!);
  }

  @Post("my/approval-matrices")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createMyApprovalMatrix(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateApprovalMatrixDto,
  ) {
    return this.institutions.createApprovalMatrix(req.user!, body);
  }

  @Get("my/sla-rules")
  @UseGuards(JwtAuthGuard)
  listMySlaRules(@Req() req: AuthenticatedRequest) {
    return this.institutions.listSlaRules(req.user!);
  }

  @Post("my/sla-rules")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createMySlaRule(@Req() req: AuthenticatedRequest, @Body() body: CreateSlaRuleDto) {
    return this.institutions.createSlaRule(req.user!, body);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR")
  list(
    @Query("status") status?: string,
    @Query("type") type?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.institutions.list(
      status,
      type,
      search,
      page ? Number(page) : 0,
      size ? Number(size) : 50,
    );
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard)
  getOne(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.getById(req.user!, id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateInstitutionProfileDto,
  ) {
    return this.institutions.updateProfile(req.user!, id, body);
  }

  @Post(":id/onboarding/transition")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  transitionOnboarding(
    @Param("id") id: string,
    @Body() body: OnboardingTransitionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.institutions.transitionOnboarding(
      req.user!,
      id,
      body,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post(":id/activate")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  activate(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.institutions.transitionOnboarding(
      req.user!,
      id,
      { targetStatus: "ACTIVE", reason: body?.reason || "Activated by Platform Operator" },
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post(":id/suspend")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  suspend(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.institutions.transitionOnboarding(
      req.user!,
      id,
      { targetStatus: "SUSPENDED", reason: body?.reason || "Suspended by Platform Operator" },
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Patch(":id/status")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  changeStatus(
    @Param("id") id: string,
    @Body() body: ChangeInstitutionStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.institutions.changeStatus(
      id,
      body.status,
      body.reason,
      request.user!,
      body.onboardingStage,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get(":id/products")
  @UseGuards(JwtAuthGuard)
  listProducts(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listInstitutionProducts(req.user!, id);
  }

  @Post(":id/products")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR")
  activateProduct(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: ActivateProductDto,
  ) {
    return this.institutions.activateInstitutionProduct(req.user!, id, body);
  }

  @Post(":id/branches")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createBranchForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateBranchDto,
  ) {
    return this.institutions.createBranch(req.user!, body, id);
  }

  @Get(":id/branches")
  @UseGuards(JwtAuthGuard)
  listBranchesForInstitution(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listBranches(req.user!, id);
  }

  @Post(":id/invitations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  inviteUserForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: InviteInstitutionUserDto,
  ) {
    return this.institutions.inviteInstitutionUser(req.user!, id, body);
  }

  @Get(":id/invitations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  listInvitationsForInstitution(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listInvitations(req.user!, id);
  }

  @Post(":id/invitations/:invId/revoke")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  revokeInvitationForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("invId") invId: string,
  ) {
    return this.institutions.revokeInvitation(req.user!, id, invId);
  }

  @Post(":id/users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  createUserForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateInstitutionUserDto,
  ) {
    return this.institutions.createInstitutionUser(req.user!, body, id);
  }

  @Get(":id/users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "BRANCH_MANAGER", "PLATFORM_OPERATOR", "REGULATOR")
  listUsersForInstitution(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listInstitutionUsers(req.user!, id);
  }

  @Get(":id/users/:userId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR", "REGULATOR")
  getUserForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
  ) {
    return this.institutions.getInstitutionUser(req.user!, id, userId);
  }

  @Patch(":id/users/:userId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  updateUserForInstitution(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body() body: UpdateInstitutionUserDto,
  ) {
    return this.institutions.updateInstitutionUser(req.user!, userId, body, id);
  }

  @Post(":id/users/:userId/roles")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  assignUserRole(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body() body: AssignUserRoleDto,
  ) {
    return this.institutions.updateInstitutionUser(
      req.user!,
      userId,
      { roleCode: body.roleCode },
      id,
    );
  }

  @Post(":id/users/:userId/suspend")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  suspendUser(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
  ) {
    return this.institutions.updateInstitutionUser(req.user!, userId, { status: "SUSPENDED" }, id);
  }

  @Post(":id/users/:userId/reactivate")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "PLATFORM_OPERATOR")
  reactivateUser(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
  ) {
    return this.institutions.updateInstitutionUser(req.user!, userId, { status: "ACTIVE" }, id);
  }

  @Get(":id/roles")
  @UseGuards(JwtAuthGuard)
  listRoles(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listRolesForInstitution(req.user!, id);
  }

  @Get(":id/permissions")
  @UseGuards(JwtAuthGuard)
  listPermissions(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listPermissionsCatalog(req.user!, id);
  }

  @Get(":id/delegations")
  @UseGuards(JwtAuthGuard)
  listDelegations(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listDelegations(req.user!, id);
  }

  @Post(":id/delegations")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "ISSUER_APPROVER")
  createDelegation(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateDelegationDto,
  ) {
    return this.institutions.createDelegation(req.user!, id, body);
  }

  @Post(":id/delegations/:delegationId/revoke")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("INSTITUTION_ADMIN", "ISSUER_APPROVER")
  revokeDelegation(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("delegationId") delegationId: string,
  ) {
    return this.institutions.revokeDelegation(req.user!, id, delegationId);
  }
}

@Controller("api/v1/branches")
@UseGuards(JwtAuthGuard)
export class BranchesController {
  constructor(private readonly institutions: InstitutionsService) {}

  @Get(":id")
  getBranch(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.getBranch(req.user!, id);
  }

  @Patch(":id")
  @UseGuards(RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  updateBranch(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateBranchDto,
  ) {
    return this.institutions.updateBranch(req.user!, id, body);
  }

  @Post(":id/deactivate")
  @UseGuards(RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  deactivateBranch(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.updateBranch(req.user!, id, { status: "INACTIVE" });
  }

  @Post(":id/activate")
  @UseGuards(RolesGuard)
  @Roles("INSTITUTION_ADMIN")
  activateBranch(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.updateBranch(req.user!, id, { status: "ACTIVE" });
  }

  @Get(":id/members")
  listMembers(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.institutions.listBranchMembers(req.user!, id);
  }

  @Post(":id/members")
  @UseGuards(RolesGuard)
  @Roles("INSTITUTION_ADMIN", "BRANCH_MANAGER")
  assignMember(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AssignBranchMemberDto,
  ) {
    return this.institutions.assignBranchMember(req.user!, id, body);
  }

  @Delete(":id/members/:userId")
  @UseGuards(RolesGuard)
  @Roles("INSTITUTION_ADMIN", "BRANCH_MANAGER")
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
  ) {
    return this.institutions.removeBranchMember(req.user!, id, userId);
  }
}
