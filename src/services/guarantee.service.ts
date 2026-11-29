import { mockApi, mockMutation } from "@/lib/mock-api";
import { ApiClient, ApiClientError } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { guarantees } from "@/mocks/guarantees";
import type { Guarantee, GuaranteeStatus } from "@/types";

interface PublicVerificationPayload {
  reference: string;
  verificationReference: string;
  issuerName: string;
  guaranteeType: string;
  amount: number | null;
  currency: string;
  publicVisibleAmount: boolean;
  status: string;
  issueDate: string;
  expiryDate: string;
  version: number;
  verifiedAt: string;
}

function formatIsoDate(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export const guaranteeService = {
  list(): Promise<Guarantee[]> {
    return mockApi(guarantees);
  },

  getByReference(reference: string): Promise<Guarantee | null> {
    const normalized = reference.trim().toUpperCase();
    const guarantee =
      guarantees.find(
        (item) =>
          item.reference.toUpperCase() === normalized ||
          item.verificationReference.toUpperCase() === normalized,
      ) ?? null;
    return mockApi(guarantee, { delay: 520 });
  },

  async verify(
    collection: Guarantee[],
    reference: string,
  ): Promise<Guarantee | null> {
    const normalized = reference.trim().toUpperCase();
    try {
      const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
      const remote = await client.get<PublicVerificationPayload>(
        `/api/v1/public/verification/${encodeURIComponent(normalized)}`,
      );
      return {
        id: remote.reference,
        reference: remote.reference,
        verificationReference: remote.verificationReference,
        bankGuaranteeNumber: remote.reference,
        applicant: "Protected by public disclosure policy",
        beneficiary: "Protected by public disclosure policy",
        bank: remote.issuerName,
        branch: "Registered Issuer",
        type: remote.guaranteeType,
        amount: remote.amount ?? 0,
        currency: "ETB",
        issueDate: formatIsoDate(remote.issueDate),
        expiryDate: formatIsoDate(remote.expiryDate),
        contractReference: "—",
        contractTitle: remote.guaranteeType,
        status: (remote.status as GuaranteeStatus) || "ACTIVE",
        version: remote.version ?? 1,
        publicVisibleAmount: remote.publicVisibleAmount,
        signatureStatus: "SIGNED",
        documents: [],
        versions: [],
        timeline: [],
      };
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 404) {
        return null;
      }
      // Fall back to local collection only when API is unreachable.
      const guarantee =
        collection.find(
          (item) =>
            item.reference.toUpperCase() === normalized ||
            item.verificationReference.toUpperCase() === normalized,
        ) ?? null;
      return guarantee;
    }
  },

  async saveLifecycleRequest(
    label: string,
    guaranteeIdOrRef?: string,
    requestedValue?: string,
    reason?: string,
  ): Promise<{ reference: string }> {
    const token = currentAccessToken();
    if (guaranteeIdOrRef && (token || config.useDevTokens)) {
      try {
        const client = new ApiClient({
          baseUrl: config.apiBaseUrl,
          getToken: currentAccessToken,
        });
        return await client.post<{ reference: string }>(
          `/api/v1/guarantees/${encodeURIComponent(guaranteeIdOrRef)}/lifecycle-requests`,
          {
            requestType: label,
            requestedValue,
            reason: reason || `Requested ${label.toLowerCase()}`,
          },
        );
      } catch {
        // Fallback for non-persisted fixture guarantees.
      }
    }
    return mockMutation({
      reference: label.toUpperCase().slice(0, 3) + "-2026-" + String(Math.floor(100 + Math.random() * 899)),
    });
  },
};
