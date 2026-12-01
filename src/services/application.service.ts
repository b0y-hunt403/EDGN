import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import type { ApplicationStatus, NewGuaranteeDraft } from "@/types";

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
  async submitRemote(draft: NewGuaranteeDraft): Promise<RemoteSubmission | null> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.post<RemoteSubmission>(
      "/api/v1/applications",
      {
        guaranteeType: draft.type,
        productCode: draft.productCode,
        applicantName: draft.applicant,
        beneficiaryName: draft.beneficiary,
        issuerName: draft.issuerName ?? draft.bankId,
        issuerCode: draft.issuerCode,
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
};
