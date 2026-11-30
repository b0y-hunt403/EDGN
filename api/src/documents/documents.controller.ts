import {
  Body,
  Controller,
  Get,
  Param,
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
import { DocumentsService } from "./documents.service";

@Controller("api/v1/documents")
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  upload(
    @Req() req: AuthenticatedRequest,
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body("entityType") entityType: string,
    @Body("entityId") entityId: string,
    @Body("category") category: string,
    @Body("classification") classification?: string,
    @Body("parentDocumentId") parentDocumentId?: string,
  ) {
    return this.documents.upload(
      req.user!,
      file,
      {
        entityType: entityType || "APPLICATION",
        entityId,
        category: category || "Supporting Document",
        classification,
        parentDocumentId,
      },
      String(req.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get()
  list(
    @Req() req: AuthenticatedRequest,
    @Query("entityType") entityType?: string,
    @Query("entityId") entityId?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("size") size?: string,
  ) {
    return this.documents.list(req.user!, {
      entityType,
      entityId,
      search,
      page: page ? Number(page) : 0,
      size: size ? Number(size) : 50,
    });
  }

  @Get(":id/download")
  async download(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const file = await this.documents.download(
      req.user!,
      id,
      String(req.headers["x-correlation-id"] ?? ""),
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename.replace(/"/g, "")}"`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Document-SHA256", file.sha256Hash);
    res.send(file.buffer);
  }
}
