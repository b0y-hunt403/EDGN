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
  AcceptJudicialCaseDto,
  AcknowledgeJudicialInstructionDto,
  AssignJudicialCaseDto,
  AuthenticateJudicialDecisionDto,
  AuthorizeJudicialActionDto,
  CloseJudicialCaseDto,
  CreateHearingDto,
  CreateInformationRequestDto,
  CreateJudicialInstructionDto,
  CreateJudicialReferralDto,
  DecideAppealDto,
  ExecuteJudicialInstructionDto,
  FileAppealDto,
  JudicialCaseListQueryDto,
  LinkCourtCaseDto,
  RecordJudicialDecisionDto,
  RejectJudicialInstructionDto,
  RespondInformationRequestDto,
  UpdateHearingDto,
  UpdateJudicialCaseDto,
  UpsertCourtProfileDto,
} from "./judicial.dto";
import { JudicialCaseService } from "./judicial-case.service";

@Controller("api/v1/judicial-cases")
@UseGuards(JwtAuthGuard)
export class JudicialCaseController {
  constructor(private readonly cases: JudicialCaseService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("dashboard")
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.cases.dashboard(request.user!);
  }

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: JudicialCaseListQueryDto,
  ) {
    return this.cases.list(request.user!, query);
  }

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateJudicialReferralDto,
  ) {
    return this.cases.createReferral(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Patch("hearings/:hearingId")
  updateHearing(
    @Req() request: AuthenticatedRequest,
    @Param("hearingId") hearingId: string,
    @Body() body: UpdateHearingDto,
  ) {
    return this.cases.updateHearing(
      request.user!,
      hearingId,
      body,
      this.correlationId(request),
    );
  }

  @Post("information-requests/:requestId/respond")
  respondInformationRequest(
    @Req() request: AuthenticatedRequest,
    @Param("requestId") requestId: string,
    @Body() body: RespondInformationRequestDto,
  ) {
    return this.cases.respondInformationRequest(
      request.user!,
      requestId,
      body,
      this.correlationId(request),
    );
  }

  @Post("decisions/:decisionId/authenticate")
  authenticateDecision(
    @Req() request: AuthenticatedRequest,
    @Param("decisionId") decisionId: string,
    @Body() body: AuthenticateJudicialDecisionDto,
  ) {
    return this.cases.authenticateDecision(
      request.user!,
      decisionId,
      body,
      this.correlationId(request),
    );
  }

  @Post("decisions/:decisionId/authorize-action")
  authorizeAction(
    @Req() request: AuthenticatedRequest,
    @Param("decisionId") decisionId: string,
    @Body() body: AuthorizeJudicialActionDto,
  ) {
    return this.cases.authorizeAction(
      request.user!,
      decisionId,
      body,
      this.correlationId(request),
    );
  }

  @Post("instructions/:instructionId/acknowledge")
  acknowledgeInstruction(
    @Req() request: AuthenticatedRequest,
    @Param("instructionId") instructionId: string,
    @Body() body: AcknowledgeJudicialInstructionDto,
  ) {
    return this.cases.acknowledgeInstruction(
      request.user!,
      instructionId,
      body,
      this.correlationId(request),
    );
  }

  @Post("instructions/:instructionId/execute")
  executeInstruction(
    @Req() request: AuthenticatedRequest,
    @Param("instructionId") instructionId: string,
    @Body() body: ExecuteJudicialInstructionDto,
  ) {
    return this.cases.executeInstruction(
      request.user!,
      instructionId,
      body,
      this.correlationId(request),
    );
  }

  @Post("instructions/:instructionId/reject")
  rejectInstruction(
    @Req() request: AuthenticatedRequest,
    @Param("instructionId") instructionId: string,
    @Body() body: RejectJudicialInstructionDto,
  ) {
    return this.cases.rejectInstruction(
      request.user!,
      instructionId,
      body,
      this.correlationId(request),
    );
  }

  @Post("appeals/:appealId/decide")
  decideAppeal(
    @Req() request: AuthenticatedRequest,
    @Param("appealId") appealId: string,
    @Body() body: DecideAppealDto,
  ) {
    return this.cases.decideAppeal(
      request.user!,
      appealId,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id")
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.cases.get(request.user!, id);
  }

  @Patch(":id")
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateJudicialCaseDto,
  ) {
    return this.cases.update(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/accept")
  accept(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AcceptJudicialCaseDto,
  ) {
    return this.cases.accept(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/link")
  link(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LinkCourtCaseDto,
  ) {
    return this.cases.linkCase(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/assign")
  assign(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: AssignJudicialCaseDto,
  ) {
    return this.cases.assign(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/hearings")
  async listHearings(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    const detail = await this.cases.get(request.user!, id);
    return { content: detail.hearings, totalElements: detail.hearings.length };
  }

  @Post(":id/hearings")
  createHearing(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateHearingDto,
  ) {
    return this.cases.createHearing(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/information-requests")
  async listInformationRequests(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    const detail = await this.cases.get(request.user!, id);
    return {
      content: detail.informationRequests,
      totalElements: detail.informationRequests.length,
    };
  }

  @Post(":id/information-requests")
  createInformationRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateInformationRequestDto,
  ) {
    return this.cases.createInformationRequest(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/decisions")
  async listDecisions(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    const detail = await this.cases.get(request.user!, id);
    return { content: detail.decisions, totalElements: detail.decisions.length };
  }

  @Post(":id/decisions")
  recordDecision(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: RecordJudicialDecisionDto,
  ) {
    return this.cases.recordDecision(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/instructions")
  async listInstructions(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    const detail = await this.cases.get(request.user!, id);
    return { content: detail.instructions, totalElements: detail.instructions.length };
  }

  @Post(":id/instructions")
  createInstruction(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CreateJudicialInstructionDto,
  ) {
    return this.cases.createInstruction(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/appeals")
  async listAppeals(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    const detail = await this.cases.get(request.user!, id);
    return { content: detail.appeals, totalElements: detail.appeals.length };
  }

  @Post(":id/appeals")
  fileAppeal(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: FileAppealDto,
  ) {
    return this.cases.fileAppeal(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/close")
  close(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CloseJudicialCaseDto,
  ) {
    return this.cases.closeCase(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get(":id/evidence")
  listEvidence(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.cases.listEvidence(request.user!, id);
  }
}

@Controller("api/v1/courts")
@UseGuards(JwtAuthGuard)
export class CourtDirectoryController {
  constructor(private readonly cases: JudicialCaseService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.cases.listCourts(request.user!);
  }

  @Post(":institutionId/profile")
  upsertProfile(
    @Req() request: AuthenticatedRequest,
    @Param("institutionId") institutionId: string,
    @Body() body: UpsertCourtProfileDto,
  ) {
    return this.cases.upsertCourtProfile(
      request.user!,
      institutionId,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }
}
