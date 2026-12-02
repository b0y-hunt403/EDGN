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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AuthenticatedRequest, JwtAuthGuard } from "../common/jwt-auth.guard";
import { EvidenceService } from "./evidence.service";
import { UpdateEvidenceLinksDto, VoidEvidenceDto } from "./legal.dto";

@Controller("api/v1/evidence")
@UseGuards(JwtAuthGuard)
export class EvidenceController {
  constructor(private readonly evidence: EvidenceService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: 15 * 1024 * 1024 } }),
  )
  upload(
    @Req() request: AuthenticatedRequest,
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body()
    body: {
      guaranteeId?: string;
      claimId?: string;
      disputeId?: string;
      judicialCaseId?: string;
      legalHoldId?: string;
      category?: string;
      title?: string;
      description?: string;
      retentionUntil?: string;
    },
  ) {
    return this.evidence.upload(
      request.user!,
      file,
      {
        guaranteeId: body.guaranteeId || undefined,
        claimId: body.claimId || undefined,
        disputeId: body.disputeId || undefined,
        judicialCaseId: body.judicialCaseId || undefined,
        legalHoldId: body.legalHoldId || undefined,
        category: body.category || "OTHER",
        title: body.title || "",
        description: body.description || undefined,
        retentionUntil: body.retentionUntil || undefined,
      },
      this.correlationId(request),
    );
  }

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query("guaranteeId") guaranteeId?: string,
    @Query("claimId") claimId?: string,
    @Query("disputeId") disputeId?: string,
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return this.evidence.list(request.user!, {
      guaranteeId,
      claimId,
      disputeId,
      status,
      search,
    });
  }

  @Get(":id")
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.evidence.get(request.user!, id);
  }

  @Get(":id/access")
  async access(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    const detail = await this.evidence.get(request.user!, id);
    return { content: detail.accessHistory ?? [], totalElements: detail.accessHistory?.length ?? 0 };
  }

  @Get(":id/verify")
  verify(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.evidence.verify(request.user!, id, this.correlationId(request));
  }

  @Get(":id/download")
  async download(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const file = await this.evidence.download(
      request.user!,
      id,
      {
        ip: request.ip,
        userAgent: String(request.headers["user-agent"] ?? ""),
      },
      this.correlationId(request),
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename.replace(/"/g, "")}"`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Evidence-SHA256", file.sha256Hash);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(file.buffer);
  }

  @Patch(":id")
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: UpdateEvidenceLinksDto,
  ) {
    return this.evidence.updateLinks(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Delete(":id")
  void(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: VoidEvidenceDto,
  ) {
    return this.evidence.void(
      request.user!,
      id,
      body.reason,
      this.correlationId(request),
    );
  }
}
