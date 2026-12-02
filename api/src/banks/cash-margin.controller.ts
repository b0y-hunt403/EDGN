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
  BalanceInquiryDto,
  CashMarginDecisionDto,
  CreateCashMarginDto,
  ReleaseCashMarginDto,
  VerifyBankAccountDto,
} from "./cash-margin.dto";
import { CashMarginService } from "./cash-margin.service";

@Controller("api/v1")
@UseGuards(JwtAuthGuard)
export class CashMarginController {
  constructor(private readonly cashMargin: CashMarginService) {}

  /** Adapter transparency: environment and capabilities (never secrets). */
  @Get("banks/adapters")
  adapters() {
    return this.cashMargin.adapterInfo();
  }

  @Get("cash-margin/accounts")
  listAccounts(@Req() request: AuthenticatedRequest) {
    return this.cashMargin.listAccounts(request.user!);
  }

  @Post("cash-margin/accounts/verify")
  verifyAccount(
    @Req() request: AuthenticatedRequest,
    @Body() body: VerifyBankAccountDto,
  ) {
    return this.cashMargin.verifyAccount(
      request.user!,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("cash-margin/accounts/balance")
  balance(
    @Req() request: AuthenticatedRequest,
    @Body() body: BalanceInquiryDto,
  ) {
    return this.cashMargin.balanceInquiry(
      request.user!,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("cash-margin/ledger")
  listLedger(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
  ) {
    return this.cashMargin.listLedger(request.user!, { status });
  }

  @Get("cash-margin/ledger/:id")
  getLedger(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.cashMargin.getLedger(request.user!, id);
  }

  @Post("cash-margin/ledger")
  initiate(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateCashMarginDto,
  ) {
    const idempotencyKey = request.headers["idempotency-key"];
    return this.cashMargin.initiate(
      request.user!,
      body,
      typeof idempotencyKey === "string" ? idempotencyKey : undefined,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("cash-margin/ledger/:id/release")
  requestRelease(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: ReleaseCashMarginDto,
  ) {
    return this.cashMargin.requestRelease(
      request.user!,
      id,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Get("cash-margin/transactions")
  listTransactions(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
  ) {
    return this.cashMargin.listTransactions(request.user!, { status });
  }

  @Get("cash-margin/transactions/:id")
  getTransaction(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.cashMargin.getTransaction(request.user!, id);
  }

  @Post("cash-margin/transactions/:id/decision")
  decide(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: CashMarginDecisionDto,
  ) {
    return this.cashMargin.decide(
      request.user!,
      id,
      body,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }

  @Post("cash-margin/transactions/:id/reconcile")
  reconcile(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.cashMargin.reconcile(
      request.user!,
      id,
      String(request.headers["x-correlation-id"] ?? ""),
    );
  }
}
