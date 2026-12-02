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
  CreateJudicialCaseDto,
  UpdateJudicialCaseDto,
} from "./legal.dto";
import { JudicialCaseService } from "./judicial-case.service";

@Controller("api/v1/judicial-cases")
@UseGuards(JwtAuthGuard)
export class JudicialCaseController {
  constructor(private readonly cases: JudicialCaseService) {}

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query("disputeId") disputeId?: string,
  ) {
    return this.cases.list(request.user!, { disputeId });
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: CreateJudicialCaseDto) {
    return this.cases.create(
      request.user!,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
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
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }
}
