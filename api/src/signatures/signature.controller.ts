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
  CancelSigningRequestDto,
  CreateSigningRequestDto,
  RegisterCertificateDto,
  RevokeCertificateDto,
  SignatureRequestQueryDto,
  SignRequestDto,
  SubmitSignatureDto,
  UpdateCertificateStatusDto,
} from "./signature.dto";
import { SignatureService } from "./signature.service";

@Controller("api/v1/signatures")
@UseGuards(JwtAuthGuard)
export class SignatureController {
  constructor(private readonly signatures: SignatureService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("provider-status")
  providerStatus(@Req() request: AuthenticatedRequest) {
    return this.signatures.getProviderStatus(request.user!);
  }

  @Get("certificates")
  listCertificates(
    @Req() request: AuthenticatedRequest,
    @Query("branchId") branchId?: string,
  ) {
    return this.signatures.listCertificates(request.user!, branchId);
  }

  @Get("certificates/:id")
  getCertificate(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.signatures.getCertificate(request.user!, id);
  }

  @Post("certificates")
  registerCertificate(
    @Req() request: AuthenticatedRequest,
    @Body() body: RegisterCertificateDto,
  ) {
    return this.signatures.registerCertificate(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Patch("certificates/:id/status")
  updateCertificateStatus(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateCertificateStatusDto,
  ) {
    return this.signatures.updateCertificateStatus(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("certificates/:id/validate")
  validateCertificate(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.signatures.validateCertificate(
      request.user!,
      id,
      this.correlationId(request),
    );
  }

  @Patch("certificates/:id/revoke")
  revokeCertificate(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: RevokeCertificateDto,
  ) {
    return this.signatures.revokeCertificate(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get("requests")
  listRequests(
    @Req() request: AuthenticatedRequest,
    @Query() query: SignatureRequestQueryDto,
  ) {
    return this.signatures.listRequests(request.user!, query);
  }

  @Get("requests/:id")
  getRequest(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.signatures.getRequest(request.user!, id);
  }

  @Post("requests")
  createRequest(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateSigningRequestDto,
  ) {
    return this.signatures.createRequest(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Post("requests/:id/sign")
  signRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: SignRequestDto,
  ) {
    return this.signatures.signRequest(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("requests/:id/submit")
  submitSignature(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: SubmitSignatureDto,
  ) {
    return this.signatures.submitSignature(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("requests/:id/verify")
  verifyRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.signatures.verifyRequest(
      request.user!,
      id,
      this.correlationId(request),
    );
  }

  @Post("requests/:id/cancel")
  cancelRequest(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CancelSigningRequestDto,
  ) {
    return this.signatures.cancelRequest(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }
}
