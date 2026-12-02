import { ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";

/**
 * Bank core-banking adapter boundary.
 *
 * The platform must never fabricate a successful financial operation. Each issuer bank is
 * expected to provide its own approved API specification (OAuth2/mTLS, idempotency,
 * status inquiry). Until such an adapter is configured, the runtime uses an explicitly
 * labelled SANDBOX adapter in non-production, and refuses financial execution in
 * production with an UNAVAILABLE adapter.
 */

export type BankAdapterEnvironment = "SANDBOX" | "PRODUCTION" | "UNAVAILABLE";

export interface BankAdapterInfo {
  code: string;
  provider: string;
  environment: BankAdapterEnvironment;
  capabilities: string[];
  liveFinancialExecution: boolean;
  notice: string;
}

export interface VerifyAccountInput {
  accountNumber: string;
  accountHolderName?: string;
  customerTin?: string;
  bankCode?: string;
  currency?: string;
}

export interface VerifyAccountResult {
  status: "VERIFIED" | "FAILED";
  accountStatus: "ACTIVE" | "BLOCKED" | "CLOSED";
  ownershipMatch: boolean;
  tinMatch: boolean;
  reference: string;
  message: string;
}

export interface BalanceInquiryInput {
  accountNumber: string;
  currency?: string;
}

export interface BalanceInquiryResult {
  status: "SUCCESS" | "FAILED";
  ledgerBalance: number;
  availableBalance: number;
  existingHolds: number;
  currency: string;
  reference: string;
  message: string;
}

export interface ExecuteTransactionInput {
  action: "TRANSFER" | "HOLD" | "RELEASE" | "REFUND";
  amount: number;
  currency: string;
  sourceAccountNumber: string;
  destinationAccountReference?: string | null;
  idempotencyKey: string;
}

export interface ExecuteTransactionResult {
  status: "SUCCESS" | "FAILED" | "PENDING";
  bankReference: string;
  confirmationReference?: string;
  message: string;
}

export interface TransactionStatusResult {
  status: "SUCCESS" | "FAILED" | "PENDING";
  bankReference: string;
  message: string;
}

export interface BankAdapter {
  readonly info: BankAdapterInfo;
  verifyAccount(input: VerifyAccountInput): Promise<VerifyAccountResult>;
  getBalance(input: BalanceInquiryInput): Promise<BalanceInquiryResult>;
  executeTransaction(input: ExecuteTransactionInput): Promise<ExecuteTransactionResult>;
  getTransactionStatus(reference: string): Promise<TransactionStatusResult>;
}

function digitsOnly(value: string): string {
  return (value ?? "").replace(/[^0-9]/g, "");
}

function sandboxBalance(accountNumber: string): number {
  const digits = digitsOnly(accountNumber);
  const last4 = Number(digits.slice(-4) || "0");
  return 100_000 + last4 * 1_000;
}

/**
 * Deterministic sandbox adapter for local/demo/UAT environments. It performs no real
 * financial operation and is always reported as SANDBOX.
 */
export class SandboxBankAdapter implements BankAdapter {
  readonly info: BankAdapterInfo = {
    code: "NDGP_SANDBOX_BANK",
    provider: "NDGP Sandbox Core Banking",
    environment: "SANDBOX",
    capabilities: [
      "ACCOUNT_VERIFICATION",
      "BALANCE_INQUIRY",
      "CASH_MARGIN_TRANSFER",
      "FUNDS_HOLD",
      "FUNDS_RELEASE",
      "CASH_MARGIN_REFUND",
      "TRANSACTION_STATUS",
    ],
    liveFinancialExecution: false,
    notice:
      "Sandbox adapter: deterministic test responses only. No bank funds are moved. Replace with the issuer's approved core-banking adapter for production.",
  };

  async verifyAccount(input: VerifyAccountInput): Promise<VerifyAccountResult> {
    const digits = digitsOnly(input.accountNumber);
    if (digits.length < 6) {
      return {
        status: "FAILED",
        accountStatus: "CLOSED",
        ownershipMatch: false,
        tinMatch: false,
        reference: `SBX-VER-${randomUUID().slice(0, 8).toUpperCase()}`,
        message: "Account number must contain at least 6 digits.",
      };
    }
    const accountStatus = digits.endsWith("0000")
      ? "CLOSED"
      : digits.endsWith("1111")
        ? "BLOCKED"
        : "ACTIVE";
    const ownershipMatch = !(input.accountHolderName ?? "").toLowerCase().includes("mismatch");
    const tinMatch = !(input.customerTin ?? "").startsWith("000");
    const verified = accountStatus !== "CLOSED" && ownershipMatch && tinMatch;
    return {
      status: verified ? "VERIFIED" : "FAILED",
      accountStatus,
      ownershipMatch,
      tinMatch,
      reference: `SBX-VER-${randomUUID().slice(0, 8).toUpperCase()}`,
      message: verified
        ? "Sandbox verification succeeded."
        : "Sandbox verification failed (closed account, ownership mismatch, or TIN mismatch).",
    };
  }

  async getBalance(input: BalanceInquiryInput): Promise<BalanceInquiryResult> {
    const digits = digitsOnly(input.accountNumber);
    if (digits.endsWith("0000")) {
      return {
        status: "FAILED",
        ledgerBalance: 0,
        availableBalance: 0,
        existingHolds: 0,
        currency: input.currency ?? "ETB",
        reference: `SBX-BAL-${randomUUID().slice(0, 8).toUpperCase()}`,
        message: "Account is closed.",
      };
    }
    const ledgerBalance = sandboxBalance(input.accountNumber);
    const last4 = Number(digits.slice(-4) || "0");
    const existingHolds = (last4 % 7) * 500;
    return {
      status: "SUCCESS",
      ledgerBalance,
      availableBalance: Math.max(ledgerBalance - existingHolds, 0),
      existingHolds,
      currency: input.currency ?? "ETB",
      reference: `SBX-BAL-${randomUUID().slice(0, 8).toUpperCase()}`,
      message: "Sandbox balance retrieved.",
    };
  }

  async executeTransaction(
    input: ExecuteTransactionInput,
  ): Promise<ExecuteTransactionResult> {
    const digits = digitsOnly(input.sourceAccountNumber);
    const bankReference = `SBX-${input.action}-${randomUUID().slice(0, 8).toUpperCase()}`;
    if (digits.endsWith("0000")) {
      return {
        status: "FAILED",
        bankReference,
        message: "Account is closed; the sandbox rejected the transaction.",
      };
    }
    if (digits.endsWith("1111") && input.action !== "RELEASE" && input.action !== "REFUND") {
      return {
        status: "FAILED",
        bankReference,
        message: "Account is blocked; the sandbox rejected the transaction.",
      };
    }
    if (
      (input.action === "TRANSFER" || input.action === "HOLD") &&
      input.amount > sandboxBalance(input.sourceAccountNumber)
    ) {
      return {
        status: "FAILED",
        bankReference,
        message: "Insufficient available balance in the sandbox account.",
      };
    }
    return {
      status: "SUCCESS",
      bankReference,
      confirmationReference: `SBX-CONF-${createHash("sha256")
        .update(`${bankReference}:${input.idempotencyKey}`)
        .digest("hex")
        .slice(0, 12)
        .toUpperCase()}`,
      message: `Sandbox ${input.action.toLowerCase()} executed successfully (no real funds moved).`,
    };
  }

  async getTransactionStatus(reference: string): Promise<TransactionStatusResult> {
    return {
      status: "SUCCESS",
      bankReference: reference,
      message: "Sandbox transaction is reported successful.",
    };
  }
}

/**
 * Production guard used when no issuer-approved adapter has been configured. Financial
 * execution fails closed rather than pretending to succeed.
 */
export class UnavailableBankAdapter implements BankAdapter {
  readonly info: BankAdapterInfo = {
    code: "UNAVAILABLE",
    provider: "No live bank adapter configured",
    environment: "UNAVAILABLE",
    capabilities: [],
    liveFinancialExecution: false,
    notice:
      "No approved core-banking adapter is configured. Financial execution is disabled until the issuer supplies approved API specifications, credentials and UAT evidence.",
  };

  private unavailable(): never {
    throw new ServiceUnavailableException({
      code: "BANK_INTEGRATION_UNAVAILABLE",
      title: "Bank integration unavailable",
      detail:
        "No approved core-banking adapter is configured for this issuer. NDGP will not simulate a financial result.",
    });
  }

  async verifyAccount(): Promise<VerifyAccountResult> {
    return this.unavailable();
  }

  async getBalance(): Promise<BalanceInquiryResult> {
    return this.unavailable();
  }

  async executeTransaction(): Promise<ExecuteTransactionResult> {
    return this.unavailable();
  }

  async getTransactionStatus(): Promise<TransactionStatusResult> {
    return this.unavailable();
  }
}

export function resolveBankAdapter(): BankAdapter {
  const mode = (process.env.BANK_INTEGRATION_MODE ?? "SANDBOX").trim().toUpperCase();
  if (mode === "PRODUCTION") {
    // A real adapter is added here once an issuer-approved specification exists.
    return new UnavailableBankAdapter();
  }
  return new SandboxBankAdapter();
}

export function adapterCatalog(): BankAdapterInfo[] {
  return [resolveBankAdapter().info];
}
