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
import {
  AuthenticatedRequest,
  JwtAuthGuard,
} from "../common/jwt-auth.guard";
import { Roles, RolesGuard } from "../common/roles.guard";
import {
  ChangeInstitutionStatusDto,
  CreateInstitutionDto,
} from "./create-institution.dto";
import { InstitutionsService } from "./institutions.service";

@Controller("api/v1/institutions")
export class InstitutionsController {
  constructor(private readonly institutions: InstitutionsService) {}

  /** Public self-service registration. The institution is created pending, never active. */
  @Post()
  register(@Body() body: CreateInstitutionDto) {
    return this.institutions.register(body);
  }

  /** Active issuing banks directory for authenticated workspace forms. */
  @Get("issuers")
  @UseGuards(JwtAuthGuard)
  listIssuers() {
    return this.institutions.listActiveIssuers();
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("PLATFORM_OPERATOR", "REGULATOR")
  list(
    @Query("status") status?: string,
    @Query("type") type?: string,
  ) {
    return this.institutions.list(status, type);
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
      request.user!.email,
    );
  }
}
