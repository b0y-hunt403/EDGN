import { ServiceUnavailableException } from "@nestjs/common";
import { createHmac } from "node:crypto";

export interface SignatureRequestInput {
  reference: string;
  documentHash: string;
  purpose: string;
  signerName?: string | null;
}

export interface SignatureProviderResult {
  signatureValue: string;
  signatureFormat: string;
  signatureReference: string;
  isProduction: boolean;
  signerName: string;
  note: string;
}

export interface SignatureProvider {
  readonly mode: "MANUAL" | "SANDBOX" | "PRODUCTION";
  readonly isProduction: boolean;
  readonly name: string;
  sign(input: SignatureRequestInput): Promise<SignatureProviderResult>;
}

export class SandboxSignatureProvider implements SignatureProvider {
  readonly mode = "SANDBOX" as const;
  readonly isProduction = false;
  readonly name = "NGELP Sandbox Signer";

  constructor(private readonly key: string) {}

  async sign(input: SignatureRequestInput): Promise<SignatureProviderResult> {
    if (!input.documentHash) {
      throw new ServiceUnavailableException({
        code: "SIGNATURE_HASH_REQUIRED",
        detail: "A document hash is required before signing.",
      });
    }
    const value = createHmac("sha256", this.key)
      .update(`${input.reference}|${input.documentHash}|${input.purpose}`)
      .digest("hex");
    return {
      signatureValue: value,
      signatureFormat: "SANDBOX_HMAC_SHA256",
      signatureReference: `SANDBOX-${input.reference}`,
      isProduction: false,
      signerName: input.signerName || "Sandbox Signer",
      note: "SANDBOX ONLY — not a qualified electronic signature and not valid for production use.",
    };
  }
}

export class ManualSignatureProvider implements SignatureProvider {
  readonly mode = "MANUAL" as const;
  readonly isProduction = false;
  readonly name = "External Manual Signature";

  async sign(input: SignatureRequestInput): Promise<SignatureProviderResult> {
    throw new ServiceUnavailableException({
      code: "MANUAL_SIGNATURE_EVIDENCE_REQUIRED",
      detail:
        "Manual signing requires external signature evidence. Use the submit-signature action with the signed evidence reference.",
    });
  }
}

export class UnavailableSignatureProvider implements SignatureProvider {
  readonly mode = "PRODUCTION" as const;
  readonly isProduction = true;
  readonly name = "Not Configured";

  async sign(_input: SignatureRequestInput): Promise<SignatureProviderResult> {
    throw new ServiceUnavailableException({
      code: "SIGNATURE_PROVIDER_NOT_CONFIGURED",
      detail:
        "No production CA/HSM/e-signature provider is configured. A signature was not created.",
    });
  }
}

export function resolveSignatureProvider(
  mode: string | null | undefined,
  sandboxKey: string | undefined,
): SignatureProvider {
  switch ((mode ?? "MANUAL").toUpperCase()) {
    case "SANDBOX":
      return new SandboxSignatureProvider(
        sandboxKey || "ngelp-sandbox-signing-key-not-for-production",
      );
    case "PRODUCTION":
      return new UnavailableSignatureProvider();
    case "MANUAL":
    default:
      return new ManualSignatureProvider();
  }
}
