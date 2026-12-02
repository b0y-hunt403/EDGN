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
  CreateLegalHoldDto,
  LegalHoldDecisionDto,
  LegalHoldReleaseDecisionDto,
  LegalHoldReleaseRequestDto,
  LegalHoldReviewDto,
} from "./legal.dto";
import { LegalHoldService } from "./legal-hold.service";

@Controller("api/v1/legal-holds")
@UseGuards(JwtAuthGuard)
export class LegalHoldController {
  constructor(private readonly legalHolds: LegalHoldService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("active")
  active(
    @Req() request: AuthenticatedRequest,
    @Query("guaranteeId") guaranteeId: string,
  ) {
    return this.legalHolds.activeHoldForGuarantee(request.user!, guaranteeId);
  }

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("guaranteeId") guaranteeId?: string,
  ) {
    return this.legalHolds.list(request.user!, { status, guaranteeId });
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: CreateLegalHoldDto) {
    return this.legalHolds.create(request.user!, body, this.correlationId(request));
  }

  @Get(":id")
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.legalHolds.get(request.user!, id);
  }

  @Post(":id/submit")
  submit(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.legalHolds.submit(request.user!, id, this.correlationId(request));
  }

  @Post(":id/decision")
  decide(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LegalHoldDecisionDto,
  ) {
    return this.legalHolds.decide(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/review")
  review(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LegalHoldReviewDto,
  ) {
    return this.legalHolds.review(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/release-request")
  requestRelease(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LegalHoldReleaseRequestDto,
  ) {
    return this.legalHolds.requestRelease(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post(":id/release-decision")
  decideRelease(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: LegalHoldReleaseDecisionDto,
  ) {
    return this.legalHolds.decideRelease(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }
}
