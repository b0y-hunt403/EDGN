import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request, Response } from "express";
import {
  AuthenticatedRequest,
  JwtAuthGuard,
  readCookie,
} from "../common/jwt-auth.guard";
import { AuthService } from "./auth.service";
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MfaCodeDto,
  MfaVerifyDto,
  RefreshTokenDto,
  RegisterApplicantDto,
  ResetPasswordDto,
  ServiceTokenDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from "./login.dto";

@Controller("api/v1/auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  registerApplicant(
    @Body() body: RegisterApplicantDto,
    @Req() req: Request,
  ) {
    return this.authService.registerApplicant(
      body,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(
      {
        email: body.email,
        phone: body.phone,
        identifier: body.identifier,
        mfaCode: body.mfaCode,
      },
      body.password,
      {
        ip: req.ip,
        userAgent: req.headers["user-agent"],
        correlationId: String(req.headers["x-correlation-id"] ?? ""),
      },
    );
    if (!("mfaRequired" in result && result.mfaRequired)) {
      this.setAuthCookies(response, result.accessToken, result.refreshToken, result.expiresIn, body.rememberMe);
    }
    return result;
  }

  @Post("mfa/verify")
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @Body() body: MfaVerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.verifyMfaLogin(
      body.challengeToken,
      body.code,
      {
        ip: req.ip,
        userAgent: req.headers["user-agent"],
        correlationId: String(req.headers["x-correlation-id"] ?? ""),
      },
    );
    this.setAuthCookies(response, result.accessToken, result.refreshToken, result.expiresIn, body.rememberMe);
    return result;
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() body: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken =
      body.refreshToken || readCookie(req.headers.cookie, "ngelp_refresh") || "";
    const result = await this.authService.refreshSession(refreshToken, {
      ip: req.ip,
      userAgent: req.headers["user-agent"],
      correlationId: String(req.headers["x-correlation-id"] ?? ""),
    });
    this.setAuthCookies(response, result.accessToken, result.refreshToken, result.expiresIn, true);
    return result;
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  async logout(
    @Body() body: RefreshTokenDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken =
      body?.refreshToken || readCookie(req.headers.cookie, "ngelp_refresh");
    await this.authService.logout(refreshToken, req.user?.sub, req.user?.sessionId);
    response.clearCookie("ngelp_token", { path: "/" });
    response.clearCookie("ngelp_refresh", { path: "/api/v1/auth" });
    return { acknowledged: true };
  }

  @Post("logout-all")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logoutAll(req.user!.sub);
    response.clearCookie("ngelp_token", { path: "/" });
    response.clearCookie("ngelp_refresh", { path: "/api/v1/auth" });
    return { acknowledged: true };
  }

  @Get("sessions")
  @UseGuards(JwtAuthGuard)
  listSessions(@Req() req: AuthenticatedRequest) {
    return this.authService.listSessions(req.user!.sub, req.user?.sessionId);
  }

  @Delete("sessions/:id")
  @UseGuards(JwtAuthGuard)
  revokeSession(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.authService.revokeSession(req.user!.sub, id);
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() body: ForgotPasswordDto, @Req() req: Request) {
    return this.authService.forgotPassword(
      body.identifier,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() body: ResetPasswordDto, @Req() req: Request) {
    return this.authService.resetPassword(
      body.token,
      body.newPassword,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("change-password")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() body: ChangePasswordDto,
  ) {
    return this.authService.changePassword(req.user!.sub, body);
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() body: VerifyEmailDto) {
    return this.authService.verifyEmail(body.token);
  }

  @Post("accept-invitation")
  @HttpCode(HttpStatus.OK)
  acceptInvitation(@Body() body: AcceptInvitationDto, @Req() req: Request) {
    return this.authService.acceptInvitation(
      body,
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("mfa/setup")
  @UseGuards(JwtAuthGuard)
  setupMfa(@Req() req: AuthenticatedRequest) {
    return this.authService.setupMfa(req.user!.sub, req.user!.email);
  }

  @Post("mfa/enable")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  enableMfa(@Req() req: AuthenticatedRequest, @Body() body: MfaCodeDto) {
    return this.authService.enableMfa(req.user!.sub, body.code);
  }

  @Post("mfa/disable")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  disableMfa(@Req() req: AuthenticatedRequest, @Body() body: MfaCodeDto) {
    return this.authService.disableMfa(req.user!.sub, body.code);
  }

  @Post("service-token")
  @HttpCode(HttpStatus.OK)
  serviceToken(@Body() body: ServiceTokenDto) {
    return this.authService.issueServiceToken(body);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthenticatedRequest) {
    return this.authService.me(request.user!.sub);
  }

  @Patch("me")
  @UseGuards(JwtAuthGuard)
  updateMe(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(request.user!.sub, body);
  }

  @Post("avatar/upload")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadAvatar(
    @Req() request: AuthenticatedRequest,
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
  ) {
    return this.authService.uploadAvatar(
      request.user!.sub,
      request.user!.institutionId ?? null,
      file,
    );
  }

  @Get("avatar/:userId")
  async getAvatar(
    @Param("userId") userId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const avatar = await this.authService.getAvatarBinary(userId);
    if (!avatar) {
      response.status(404).json({ code: "NOT_FOUND", detail: "Profile picture not found." });
      return;
    }
    response.setHeader("Content-Type", avatar.mimeType);
    response.setHeader("Content-Disposition", `inline; filename="avatar-${userId}"`);
    response.send(avatar.buffer);
  }

  @Delete("avatar")
  @UseGuards(JwtAuthGuard)
  removeAvatar(@Req() request: AuthenticatedRequest) {
    return this.authService.removeAvatar(request.user!.sub);
  }

  private setAuthCookies(
    response: Response,
    accessToken: string,
    refreshToken: string,
    expiresIn: number,
    rememberMe?: boolean,
  ) {
    const isProd = process.env.NODE_ENV === "production";
    response.cookie("ngelp_token", accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      ...(rememberMe ? { maxAge: expiresIn * 1000 } : {}),
    });
    response.cookie("ngelp_refresh", refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/api/v1/auth",
      ...(rememberMe ? { maxAge: 7 * 24 * 60 * 60 * 1000 } : {}),
    });
  }
}
