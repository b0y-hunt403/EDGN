import {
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
import type { Response } from "express";
import { AuthenticatedRequest, JwtAuthGuard } from "../common/jwt-auth.guard";
import {
  CreateFeeTransactionDto,
  CreateRefundDto,
  CreateTariffDto,
  FeePreviewQueryDto,
  FinancialReportQueryDto,
  FinancialTransactionQueryDto,
  GenerateInvoiceDto,
  InvoiceQueryDto,
  RecordSettlementDto,
  RefundDecisionDto,
  ReverseSettlementDto,
  SettleSettlementDto,
  TariffDecisionDto,
  VerifySettlementDto,
  VoidInvoiceDto,
} from "./billing.dto";
import { BillingService } from "./billing.service";

@Controller("api/v1/billing")
@UseGuards(JwtAuthGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  private correlationId(request: AuthenticatedRequest): string {
    return String(request.headers["x-correlation-id"] ?? "");
  }

  @Get("dashboard")
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.billing.dashboard(request.user!);
  }

  @Get("tariffs")
  listTariffs(@Req() request: AuthenticatedRequest) {
    return this.billing.listTariffs(request.user!);
  }

  @Post("tariffs")
  createTariff(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateTariffDto,
  ) {
    return this.billing.createTariff(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Post("tariffs/:id/decision")
  decideTariff(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: TariffDecisionDto,
  ) {
    return this.billing.decideTariff(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Patch("tariffs/:id/retire")
  retireTariff(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.billing.retireTariff(
      request.user!,
      id,
      this.correlationId(request),
    );
  }

  @Get("fee-preview")
  previewFee(
    @Req() request: AuthenticatedRequest,
    @Query() query: FeePreviewQueryDto,
  ) {
    return this.billing.previewFee(request.user!, query);
  }

  @Get("invoices")
  listInvoices(
    @Req() request: AuthenticatedRequest,
    @Query() query: InvoiceQueryDto,
  ) {
    return this.billing.listInvoices(request.user!, query);
  }

  @Get("invoices/:id")
  getInvoice(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.billing.getInvoice(request.user!, id);
  }

  @Post("invoices/generate")
  generateInvoice(
    @Req() request: AuthenticatedRequest,
    @Body() body: GenerateInvoiceDto,
  ) {
    return this.billing.generateInvoice(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Post("invoices/:id/issue")
  issueInvoice(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.billing.issueInvoice(
      request.user!,
      id,
      this.correlationId(request),
    );
  }

  @Post("invoices/:id/void")
  voidInvoice(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: VoidInvoiceDto,
  ) {
    return this.billing.voidInvoice(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("invoices/:id/settlements")
  recordSettlement(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: RecordSettlementDto,
  ) {
    return this.billing.recordSettlement(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get("settlements")
  listSettlements(@Req() request: AuthenticatedRequest) {
    return this.billing.listSettlements(request.user!);
  }

  @Post("settlements/:id/verify")
  verifySettlement(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: VerifySettlementDto,
  ) {
    return this.billing.verifySettlement(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Post("settlements/:id/settle")
  settleSettlement(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: SettleSettlementDto,
  ) {
    return this.billing.settleSettlement(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get("transactions")
  listTransactions(
    @Req() request: AuthenticatedRequest,
    @Query() query: FinancialTransactionQueryDto,
  ) {
    return this.billing.listFeeTransactions(request.user!, query);
  }

  @Post("transactions")
  createTransaction(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateFeeTransactionDto,
  ) {
    return this.billing.createFeeTransaction(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Get("refunds")
  listRefunds(@Req() request: AuthenticatedRequest) {
    return this.billing.listRefunds(request.user!);
  }

  @Post("refunds")
  createRefund(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateRefundDto,
  ) {
    return this.billing.createRefund(
      request.user!,
      body,
      this.correlationId(request),
    );
  }

  @Post("refunds/:id/decision")
  decideRefund(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: RefundDecisionDto,
  ) {
    return this.billing.decideRefund(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }

  @Get("reconciliation")
  reconciliation(@Req() request: AuthenticatedRequest) {
    return this.billing.reconciliationSummary(request.user!);
  }

  @Get("reports")
  async reports(
    @Req() request: AuthenticatedRequest,
    @Query() query: FinancialReportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.billing.generateFinancialReport(request.user!, query);
    if (query.format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ngelp-finance-${(query.reportType || "summary").toLowerCase()}.csv"`,
      );
      res.send(result.csv);
      return;
    }
    res.json(result);
  }

  @Post("settlements/:id/reverse")
  reverseSettlement(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: ReverseSettlementDto,
  ) {
    return this.billing.reverseSettlement(
      request.user!,
      id,
      body,
      this.correlationId(request),
    );
  }
}
