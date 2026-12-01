"use client";

import { ApiClient, ApiClientError } from "@/lib/api-client";
import { config } from "@/config/runtime";

export interface VerificationResult {
  found: boolean;
  guarantee?: {
    reference: string;
    verificationReference: string;
    type: string;
    bank: string;
    amount: number;
    currency: string;
    issueDate: string;
    expiryDate: string;
    status: string;
  };
  verifiedAt: string;
}

export function useVerificationService() {
  return {
    verify: async (input: string): Promise<VerificationResult> => {
      const q = input.trim().toUpperCase();
      try {
        const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
        const remote = await client.get<{
          reference: string;
          verificationReference: string;
          issuerName: string;
          guaranteeType: string;
          amount: number | null;
          currency: string;
          status: string;
          issueDate: string;
          expiryDate: string;
          verifiedAt: string;
        }>(`/api/v1/public/verification/${encodeURIComponent(q)}`);
        return {
          found: true,
          verifiedAt: remote.verifiedAt || new Date().toISOString(),
          guarantee: {
            reference: remote.reference,
            verificationReference: remote.verificationReference,
            type: remote.guaranteeType,
            bank: remote.issuerName,
            amount: remote.amount ?? 0,
            currency: remote.currency || "ETB",
            issueDate: remote.issueDate,
            expiryDate: remote.expiryDate,
            status: remote.status,
          },
        };
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 404) {
          return { found: false, verifiedAt: new Date().toISOString() };
        }
        throw error;
      }
    },
  };
}
