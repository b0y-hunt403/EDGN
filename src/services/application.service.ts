import { mockMutation } from "@/lib/mock-api";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { banks } from "@/mocks/banks";
import type {
  Application,
  ApplicationStatus,
  NewGuaranteeDraft,
} from "@/types";

export interface RemoteSubmission {
  id: string;
  reference: string;
  status: string;
  submittedAt: string;
}

function amount(value: string): number {
  return Number(value.replaceAll(",", "")) || 0;
}

export const applicationService = {
  /**
   * Persists the application through the NGELP API. Returns null when no API session is available
   * (for example a static preview), so the caller can fall back to the local demonstration data.
   */
  async submitRemote(draft: NewGuaranteeDraft): Promise<RemoteSubmission | null> {
    const bank = banks.find((item) => item.id === draft.bankId);
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.post<RemoteSubmission>(
      "/api/v1/applications",
      {
        guaranteeType: draft.type,
        applicantName: draft.applicant,
        beneficiaryName: draft.beneficiary,
        issuerName: bank?.name ?? draft.bankId,
        issuerCode: bank?.code,
        amount: amount(draft.amount),
        currency: draft.currency,
        contractReference: draft.contractReference,
        contractTitle: draft.contractTitle,
        tenderValue: amount(draft.tenderValue),
        effectiveDate: draft.effectiveDate || undefined,
        expiryDate: draft.expiryDate || undefined,
        purpose: draft.purpose,
        branch: draft.branch,
        documents: draft.documents,
      },
      { idempotencyKey: `application-${Date.now()}` },
    );
  },

  saveDraft(
    application: Application,
    draft: NewGuaranteeDraft,
  ): Promise<Application> {
    return mockMutation({
      ...application,
      applicant: draft.applicant,
      beneficiary: draft.beneficiary,
      bankId: draft.bankId,
      type: draft.type,
      amount: Number(draft.amount.replaceAll(",", "")),
      contractReference: draft.contractReference,
      contractTitle: draft.contractTitle,
      tenderValue: Number(draft.tenderValue.replaceAll(",", "")),
      effectiveDate: draft.effectiveDate,
      expiryDate: draft.expiryDate,
      status: "DRAFT" as const,
      submittedAt: "Draft saved just now",
    });
  },

  submit(
    application: Application,
    draft: NewGuaranteeDraft,
  ): Promise<Application> {
    return mockMutation(
      {
        ...application,
        applicant: draft.applicant,
        beneficiary: draft.beneficiary,
        bankId: draft.bankId,
        type: draft.type,
        amount: Number(draft.amount.replaceAll(",", "")),
        contractReference: draft.contractReference,
        contractTitle: draft.contractTitle,
        tenderValue: Number(draft.tenderValue.replaceAll(",", "")),
        effectiveDate: draft.effectiveDate,
        expiryDate: draft.expiryDate,
        status: "SUBMITTED" as const,
        submittedAt: "01 Sep 2026, just now",
        sla: "08h 00m remaining",
        assignee: "DBE Guarantee Operations",
      },
      760,
    );
  },

  transition(
    application: Application,
    status: ApplicationStatus,
    assignee: string,
  ): Promise<Application> {
    return mockMutation(
      {
        ...application,
        status,
        assignee,
        sla:
          status === "ISSUED"
            ? "Completed"
            : status === "MORE_INFORMATION_REQUIRED"
              ? "Paused · applicant response"
              : application.sla,
      },
      640,
    );
  },

  async transitionRemote(
    id: string,
    targetStatus: ApplicationStatus,
    reason?: string,
  ): Promise<RemoteSubmission | null> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.post<RemoteSubmission>(
      `/api/v1/applications/${encodeURIComponent(id)}/transition`,
      { targetStatus, reason },
      { idempotencyKey: `transition-${id}-${Date.now()}` },
    );
  },

  async issueRemote(
    applicationId: string,
    reason?: string,
  ): Promise<{
    id: string;
    reference: string;
    verificationReference: string;
    applicantName: string;
    beneficiaryName: string;
    issuerName: string;
    guaranteeType: string;
    amount: number;
    currency: string;
    status: string;
    issueDate: string;
    expiryDate: string;
    branch: string;
    contractReference?: string;
    contractTitle?: string;
    version: number;
  } | null> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.post("/api/v1/guarantees/issue", { applicationId, reason });
  },
};
