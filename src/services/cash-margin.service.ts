import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";

export type CashMarginEnvironment = "SANDBOX" | "PRODUCTION" | "UNAVAILABLE";

export interface BankAdapterInfo {
  code: string;
  provider: string;
  environment: CashMarginEnvironment;
  capabilities: string[];
  liveFinancialExecution: boolean;
  notice: string;
}

export interface BankAdapterCatalog {
  adapters: BankAdapterInfo[];
  integrationMode: string;
  notice: string;
}

export interface CashMarginAccount {
  id: string;
  issuerInstitutionId: string;
  applicantInstitutionId: string | null;
  applicationId: string | null;
  accountHolderName: string | null;
  accountNumberMasked: string;
  bankCode: string | null;
  currency: string;
  status: string;
  verificationStatus: string;
  verifiedAt: string | null;
  adapterCode: string | null;
  createdAt: string;
}

export interface CashMarginLedger {
  id: string;
  reference: string;
  guaranteeId: string | null;
  guaranteeReference: string | null;
  applicationId: string | null;
  applicantInstitutionId: string | null;
  issuerInstitutionId: string;
  sourceAccountId: string | null;
  sourceAccountMasked: string | null;
  marginAccountReference: string | null;
  guaranteeAmount: number;
  marginPercentage: number | null;
  marginAmount: number;
  currency: string;
  method: string;
  status: string;
  bankTransactionReference: string | null;
  bankConfirmationReference: string | null;
  transferredAt: string | null;
  releasedAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
  transactions?: CashMarginTransaction[];
}

export interface CashMarginTransaction {
  id: string;
  reference: string;
  ledgerId: string;
  ledgerReference?: string;
  action: string;
  amount: number;
  currency: string;
  status: string;
  initiatedByUserId: string;
  approvedByUserId: string | null;
  rejectedByUserId: string | null;
  decisionReason: string | null;
  adapterCode: string | null;
  environment: CashMarginEnvironment | null;
  adapterReference: string | null;
  adapterStatus: string | null;
  attemptCount: number;
  lastError: string | null;
  requestedAt: string;
  approvedAt: string | null;
  executedAt: string | null;
  createdAt: string;
}

function client(): ApiClient {
  return new ApiClient({
    baseUrl: config.apiBaseUrl,
    getToken: currentAccessToken,
  });
}

export const cashMarginService = {
  adapterCatalog(): Promise<BankAdapterCatalog> {
    return client().get<BankAdapterCatalog>("/api/v1/banks/adapters");
  },

  listAccounts(): Promise<{ content: CashMarginAccount[]; totalElements: number }> {
    return client().get("/api/v1/cash-margin/accounts");
  },

  verifyAccount(input: {
    accountNumber: string;
    accountHolderName?: string;
    customerTin?: string;
    bankCode?: string;
    currency?: string;
    applicationId?: string;
  }): Promise<{
    accountId: string;
    accountNumberMasked: string;
    status: string;
    accountStatus: string;
    ownershipMatch: boolean;
    tinMatch: boolean;
    adapter: BankAdapterInfo;
    reference: string;
    message: string;
    verifiedAt: string | null;
  }> {
    return client().post("/api/v1/cash-margin/accounts/verify", input);
  },

  balance(input: { accountId?: string; accountNumber?: string; currency?: string }): Promise<{
    accountId: string;
    accountNumberMasked: string;
    status: string;
    ledgerBalance: number;
    availableBalance: number;
    existingHolds: number;
    currency: string;
    reference: string;
    message: string;
    environment: CashMarginEnvironment;
  }> {
    return client().post("/api/v1/cash-margin/accounts/balance", input);
  },

  listLedger(status?: string): Promise<{ content: CashMarginLedger[]; totalElements: number }> {
    return client().get("/api/v1/cash-margin/ledger", {
      query: status ? { status } : undefined,
    });
  },

  getLedger(id: string): Promise<CashMarginLedger> {
    return client().get(`/api/v1/cash-margin/ledger/${encodeURIComponent(id)}`);
  },

  initiate(input: {
    guaranteeId?: string;
    applicationId?: string;
    sourceAccountId: string;
    guaranteeAmount?: number;
    currency?: string;
    marginPercentage?: number;
    marginAmount?: number;
    method: "TRANSFER_TO_CASH_MARGIN_ACCOUNT" | "BLOCK_IN_APPLICANT_ACCOUNT";
    marginAccountReference?: string;
  }): Promise<{ ledger: CashMarginLedger; transaction: CashMarginTransaction }> {
    return client().post("/api/v1/cash-margin/ledger", input, {
      idempotencyKey:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `cm-${Date.now()}`,
    });
  },

  requestRelease(
    ledgerId: string,
    input: { reason: string; beneficiaryReleaseConfirmed?: boolean; releaseEvidenceReference?: string },
  ): Promise<CashMarginTransaction> {
    return client().post(
      `/api/v1/cash-margin/ledger/${encodeURIComponent(ledgerId)}/release`,
      input,
    );
  },

  listTransactions(status?: string): Promise<{
    content: CashMarginTransaction[];
    totalElements: number;
  }> {
    return client().get("/api/v1/cash-margin/transactions", {
      query: status ? { status } : undefined,
    });
  },

  decide(
    transactionId: string,
    decision: "APPROVE" | "REJECT",
    reason?: string,
  ): Promise<CashMarginTransaction> {
    return client().post(
      `/api/v1/cash-margin/transactions/${encodeURIComponent(transactionId)}/decision`,
      { decision, reason },
    );
  },

  reconcile(transactionId: string): Promise<CashMarginTransaction> {
    return client().post(
      `/api/v1/cash-margin/transactions/${encodeURIComponent(transactionId)}/reconcile`,
    );
  },
};
