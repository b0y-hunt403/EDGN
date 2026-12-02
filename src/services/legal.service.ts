import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";

export type LegalHoldStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "ACTIVE"
  | "UNDER_REVIEW"
  | "RELEASE_REQUESTED"
  | "RELEASED"
  | "REJECTED";

export interface LegalHoldEvent {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  actorName: string | null;
  reason: string | null;
  createdAt: string;
}

export interface LegalHold {
  id: string;
  reference: string;
  guaranteeId: string;
  guaranteeReference: string | null;
  claimId: string | null;
  disputeId: string | null;
  judicialCaseId: string | null;
  issuerInstitutionId: string;
  reason: string;
  holdType: string;
  requestingAuthority: string;
  authorityReference: string | null;
  requestedByUserId: string;
  requestedByName: string | null;
  approvedByUserId: string | null;
  approvedByName: string | null;
  releasedByUserId: string | null;
  releasedByName: string | null;
  effectiveDate: string;
  reviewDate: string | null;
  expiryDate: string | null;
  status: LegalHoldStatus;
  approvedAt: string | null;
  releaseRequestedAt: string | null;
  releaseRequestedBy: string | null;
  releaseReason: string | null;
  releasedAt: string | null;
  lastReviewedAt: string | null;
  lastReviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
  events?: LegalHoldEvent[];
  evidence?: EvidenceRecord[];
}

export type EvidenceStatus = "ACTIVE" | "VOID";

export interface EvidenceRecord {
  id: string;
  reference: string;
  documentId: string;
  guaranteeId: string | null;
  guaranteeReference: string | null;
  claimId: string | null;
  disputeId: string | null;
  disputeReference: string | null;
  judicialCaseId: string | null;
  judicialCaseReference: string | null;
  legalHoldId: string | null;
  legalHoldReference: string | null;
  issuerInstitutionId: string | null;
  category: string;
  title: string;
  description: string | null;
  status: EvidenceStatus;
  retentionUntil: string | null;
  registeredByUserId: string;
  registeredByName: string | null;
  voidedByUserId: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  document: {
    id: string;
    originalFilename: string | null;
    mimeType: string | null;
    sizeBytes: number;
    sha256Hash: string | null;
    versionNo: number;
    uploadedByUserId: string | null;
    createdAt: string;
  };
}

export interface EvidenceAccessEntry {
  id: string;
  action: string;
  outcome: string;
  actorName: string | null;
  actorInstitutionName: string | null;
  detail: string | null;
  createdAt: string;
}

export interface EvidenceDetail extends EvidenceRecord {
  activeLegalHold: {
    id: string;
    reference: string;
    status: string;
    reason: string;
    requesting_authority: string;
  } | null;
  accessHistory: EvidenceAccessEntry[];
}

export interface IntegrityResult {
  evidenceId: string;
  reference: string;
  intact: boolean;
  expectedHash: string;
  actualHash: string | null;
  status: string;
}

export interface JudicialCase {
  id: string;
  reference: string;
  courtCaseNumber: string | null;
  courtName: string;
  caseType: string;
  guaranteeId: string;
  guaranteeReference: string | null;
  claimId: string | null;
  disputeId: string | null;
  disputeReference: string | null;
  issuerInstitutionId: string;
  status: string;
  externalReference: string | null;
  filingDate: string | null;
  notes: string | null;
  createdByUserId: string;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

function client(): ApiClient {
  return new ApiClient({
    baseUrl: config.apiBaseUrl,
    getToken: currentAccessToken,
  });
}

export const legalHoldService = {
  list(query?: { status?: string; guaranteeId?: string }): Promise<{
    content: LegalHold[];
    totalElements: number;
  }> {
    return client().get("/api/v1/legal-holds", { query });
  },

  get(id: string): Promise<LegalHold> {
    return client().get(`/api/v1/legal-holds/${encodeURIComponent(id)}`);
  },

  active(guaranteeId: string): Promise<{
    id: string;
    reference: string;
    status: string;
    reason: string;
    requesting_authority: string;
  } | null> {
    return client().get("/api/v1/legal-holds/active", { query: { guaranteeId } });
  },

  create(input: {
    guaranteeId: string;
    claimId?: string;
    disputeId?: string;
    judicialCaseId?: string;
    reason: string;
    holdType?: string;
    requestingAuthority: string;
    authorityReference?: string;
    effectiveDate: string;
    reviewDate?: string;
    expiryDate?: string;
    submit?: boolean;
  }): Promise<LegalHold> {
    return client().post("/api/v1/legal-holds", input);
  },

  submit(id: string): Promise<LegalHold> {
    return client().post(`/api/v1/legal-holds/${encodeURIComponent(id)}/submit`, {});
  },

  decide(id: string, input: { decision: "APPROVE" | "REJECT"; reason: string }): Promise<LegalHold> {
    return client().post(`/api/v1/legal-holds/${encodeURIComponent(id)}/decision`, input);
  },

  review(
    id: string,
    input: {
      notes: string;
      nextReviewDate?: string;
      outcome?: "MAINTAIN" | "REQUEST_RELEASE";
      releaseReason?: string;
    },
  ): Promise<LegalHold> {
    return client().post(`/api/v1/legal-holds/${encodeURIComponent(id)}/review`, input);
  },

  requestRelease(id: string, reason: string): Promise<LegalHold> {
    return client().post(`/api/v1/legal-holds/${encodeURIComponent(id)}/release-request`, { reason });
  },

  decideRelease(
    id: string,
    input: { decision: "APPROVE" | "REJECT"; reason: string },
  ): Promise<LegalHold> {
    return client().post(`/api/v1/legal-holds/${encodeURIComponent(id)}/release-decision`, input);
  },
};

export const evidenceService = {
  list(query?: {
    guaranteeId?: string;
    claimId?: string;
    disputeId?: string;
    status?: string;
    search?: string;
  }): Promise<{ content: EvidenceRecord[]; totalElements: number }> {
    return client().get("/api/v1/evidence", { query });
  },

  get(id: string): Promise<EvidenceDetail> {
    return client().get(`/api/v1/evidence/${encodeURIComponent(id)}`);
  },

  verify(id: string): Promise<IntegrityResult> {
    return client().get(`/api/v1/evidence/${encodeURIComponent(id)}/verify`);
  },

  async upload(
    file: File,
    meta: {
      guaranteeId?: string;
      claimId?: string;
      disputeId?: string;
      judicialCaseId?: string;
      legalHoldId?: string;
      category: string;
      title: string;
      description?: string;
      retentionUntil?: string;
    },
  ): Promise<{ duplicate: boolean; evidence: EvidenceRecord; message?: string }> {
    const token = currentAccessToken();
    const form = new FormData();
    form.append("file", file);
    for (const [key, value] of Object.entries(meta)) {
      if (value !== undefined && value !== null && value !== "") {
        form.append(key, String(value));
      }
    }
    const response = await fetch(`${config.apiBaseUrl}/api/v1/evidence/upload`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        payload?.detail || payload?.message || "Evidence upload failed.",
      );
    }
    return payload;
  },

  async download(record: EvidenceRecord): Promise<void> {
    const token = currentAccessToken();
    const response = await fetch(
      `${config.apiBaseUrl}/api/v1/evidence/${encodeURIComponent(record.id)}/download`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.detail || "Authorized evidence download failed.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = record.document.originalFilename || `${record.reference}.bin`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },

  void(id: string, reason: string): Promise<EvidenceDetail> {
    return client().request(`/api/v1/evidence/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: { reason },
    });
  },
};

export const disputeWorkflowService = {
  transition(
    id: string,
    input: { status: string; note?: string; responseDeadline?: string },
  ): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/transitions`, input);
  },

  assign(
    id: string,
    input: { assignedToUserId?: string; assignedToEmail?: string },
  ): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/assignment`, input);
  },

  respond(
    id: string,
    input: { response: string; responseDeadline?: string; documentId?: string },
  ): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/response`, input);
  },

  escalate(
    id: string,
    input: { reason: string; responseDeadline?: string },
  ): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/escalation`, input);
  },

  internalNote(id: string, note: string): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/internal-notes`, { note });
  },

  close(id: string, reason: string): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/closure`, { reason });
  },

  referToCourt(
    id: string,
    input: {
      courtName: string;
      courtCaseNumber?: string;
      caseType?: string;
      filingDate?: string;
      externalReference?: string;
      notes?: string;
    },
  ): Promise<unknown> {
    return client().post(`/api/v1/disputes/${encodeURIComponent(id)}/referral`, input);
  },
};

export const judicialCaseService = {
  list(query?: { disputeId?: string }): Promise<{
    content: JudicialCase[];
    totalElements: number;
  }> {
    return client().get("/api/v1/judicial-cases", { query });
  },

  get(id: string): Promise<JudicialCase> {
    return client().get(`/api/v1/judicial-cases/${encodeURIComponent(id)}`);
  },

  create(input: {
    guaranteeId: string;
    claimId?: string;
    disputeId?: string;
    courtName: string;
    courtCaseNumber?: string;
    caseType?: string;
    filingDate?: string;
    externalReference?: string;
    notes?: string;
  }): Promise<JudicialCase> {
    return client().post("/api/v1/judicial-cases", input);
  },

  update(
    id: string,
    input: {
      status?: string;
      courtCaseNumber?: string;
      externalReference?: string;
      notes?: string;
    },
  ): Promise<JudicialCase> {
    return client().patch(`/api/v1/judicial-cases/${encodeURIComponent(id)}`, input);
  },
};
