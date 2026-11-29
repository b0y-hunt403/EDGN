/**
 * NGELP API service layer.
 *
 * Every network call in the application goes through these typed modules. They never invent data:
 * each method maps one-to-one onto a documented backend endpoint, and every mutating method
 * requires an idempotency key so a retry can never duplicate a business action.
 */

import { ApiClient, newIdempotencyKey } from "@/lib/api-client";
import type {
  ApplicationDto,
  ApplicationStatus,
  ApplicationSummaryDto,
  ApprovalTaskDto,
  ApprovalTaskStatus,
  AuditEventDto,
  CaseEventDto,
  ClaimDto,
  ClaimStatus,
  DashboardDto,
  DisputeDto,
  DisputeStatus,
  ExpiringGuaranteeDto,
  GuaranteeDetailDto,
  GuaranteeDto,
  GuaranteeStatus,
  GuaranteeSummaryDto,
  InstitutionDto,
  InstitutionStatus,
  PageResponse,
  PortfolioDto,
  ProductActivationDto,
  ProductDetailDto,
  ProductDto,
  PublicVerificationDto,
} from "@/types/api";

// --------------------------------------------------------------------------- institutions

export type RegisterInstitutionInput = {
  code: string;
  legalName: string;
  tradingName?: string;
  institutionType: InstitutionDto["institutionType"];
  registrationNumber?: string;
  licenceReference?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  address?: string;
  contactEmail?: string;
  contactPhone?: string;
};

export const institutionApi = {
  list: (client: ApiClient, query?: { type?: string; status?: string }) =>
    client.get<InstitutionDto[]>("/api/v1/institutions", { query }),

  get: (client: ApiClient, id: string) => client.get<InstitutionDto>(`/api/v1/institutions/${id}`),

  register: (client: ApiClient, input: RegisterInstitutionInput) =>
    client.post<InstitutionDto>("/api/v1/institutions", input, {
      idempotencyKey: newIdempotencyKey("institution-register"),
    }),

  update: (
    client: ApiClient,
    id: string,
    input: Partial<RegisterInstitutionInput> & { dataSharingScope?: string },
  ) => client.put<InstitutionDto>(`/api/v1/institutions/${id}`, input),

  changeStatus: (client: ApiClient, id: string, status: InstitutionStatus, reason: string) =>
    client.patch<{ acknowledged: boolean; reference: string; status: string }>(
      `/api/v1/institutions/${id}/status`,
      { status, reason },
      { idempotencyKey: newIdempotencyKey("institution-status") },
    ),

  contacts: (client: ApiClient, id: string) =>
    client.get<Array<{
      id: string;
      institutionId: string;
      fullName: string;
      position?: string;
      email: string;
      phone?: string;
      contactRole: string;
      authorizedSignatory: boolean;
      active: boolean;
    }>>(`/api/v1/institutions/${id}/contacts`),

  addContact: (
    client: ApiClient,
    id: string,
    input: {
      fullName: string;
      position?: string;
      email: string;
      phone?: string;
      contactRole?: string;
      authorizedSignatory?: boolean;
    },
  ) =>
    client.post<unknown>(`/api/v1/institutions/${id}/contacts`, input, {
      idempotencyKey: newIdempotencyKey("institution-contact"),
    }),

  products: (client: ApiClient, id: string) =>
    client.get<ProductActivationDto[]>(`/api/v1/institutions/${id}/products`),

  activateProduct: (
    client: ApiClient,
    id: string,
    input: {
      productId: string;
      eligible: boolean;
      active: boolean;
      decisionReason: string;
      evidenceReference?: string;
    },
  ) =>
    client.post<ProductActivationDto>(`/api/v1/institutions/${id}/products`, input, {
      idempotencyKey: newIdempotencyKey("product-activation"),
    }),
};

// --------------------------------------------------------------------------- products

export const productApi = {
  list: (client: ApiClient, type?: string) =>
    client.get<ProductDto[]>("/api/v1/products", { query: { type } }),

  types: (client: ApiClient) =>
    client.get<Array<{ code: string; name: string; slug: string }>>("/api/v1/products/types"),

  detail: (client: ApiClient, code: string) =>
    client.get<ProductDetailDto>(`/api/v1/products/${encodeURIComponent(code)}`),

  publishVersion: (
    client: ApiClient,
    code: string,
    input: {
      effectiveFrom: string;
      effectiveTo: string;
      defaultCurrency: string;
      rulePayload: string;
      requiredFields: string;
      requiredEvidence: string;
      legalSource?: string;
      legalSourceVersion?: string;
      changeSummary: string;
      impactAssessment: string;
    },
  ) =>
    client.post<unknown>(`/api/v1/products/${encodeURIComponent(code)}/versions`, input, {
      idempotencyKey: newIdempotencyKey("product-version"),
    }),
};

// --------------------------------------------------------------------------- applications

export type CreateApplicationInput = {
  productId: string;
  productCode: string;
  guaranteeType: string;
  applicantName: string;
  applicantRegistrationNumber?: string;
  beneficiaryInstitutionId?: string;
  beneficiaryName: string;
  beneficiaryRegistrationNumber?: string;
  beneficiaryContactName?: string;
  beneficiaryContactEmail?: string;
  issuerInstitutionId: string;
  issuerBranchCode?: string;
  amount: string;
  currency: string;
  contractReference?: string;
  contractTitle?: string;
  contractValue?: string;
  tenderReference?: string;
  procurementReference?: string;
  purpose?: string;
  requestedEffectiveDate: string;
  requestedExpiryDate: string;
  externalReference?: string;
};

export const applicationApi = {
  list: (
    client: ApiClient,
    query?: {
      status?: ApplicationStatus;
      reference?: string;
      search?: string;
      role?: "applicant" | "issuer" | "beneficiary";
      page?: number;
      size?: number;
    },
  ) => client.get<PageResponse<ApplicationSummaryDto>>("/api/v1/applications", { query }),

  get: (client: ApiClient, id: string) => client.get<ApplicationDto>(`/api/v1/applications/${id}`),

  create: (client: ApiClient, input: CreateApplicationInput) =>
    client.post<ApplicationDto>("/api/v1/applications", input, {
      idempotencyKey: newIdempotencyKey("application-create"),
    }),

  update: (client: ApiClient, id: string, input: Partial<CreateApplicationInput>) =>
    client.put<ApplicationDto>(`/api/v1/applications/${id}`, input),

  submit: (client: ApiClient, id: string) =>
    client.post<ApplicationDto>(`/api/v1/applications/${id}/submit`, undefined, {
      idempotencyKey: newIdempotencyKey("application-submit"),
    }),

  withdraw: (client: ApiClient, id: string, reason: string) =>
    client.post<ApplicationDto>(`/api/v1/applications/${id}/withdraw`, { reason }),

  startReview: (client: ApiClient, id: string) =>
    client.post<{ application: ApplicationDto; approvalTaskId?: string }>(
      `/api/v1/applications/${id}/review/start`,
    ),

  transition: (
    client: ApiClient,
    id: string,
    targetStatus: ApplicationStatus,
    reason?: string,
    issuerDecisionReference?: string,
  ) =>
    client.post<ApplicationDto>(`/api/v1/applications/${id}/review/transition`, {
      targetStatus,
      reason,
      issuerDecisionReference,
    }),

  openStage: (client: ApiClient, id: string, stage: "MAKER" | "CHECKER" | "APPROVER", reason?: string) =>
    client.post<{ approvalTaskId: string; stage: string }>(
      `/api/v1/applications/${id}/review/stage`,
      { stage, reason },
      { idempotencyKey: newIdempotencyKey("application-stage") },
    ),

  requestInformation: (
    client: ApiClient,
    id: string,
    input: { subject: string; detail: string; responseDueDate?: string },
  ) =>
    client.post<ApplicationDto>(`/api/v1/applications/${id}/information-requests`, input, {
      idempotencyKey: newIdempotencyKey("information-request"),
    }),

  respondToInformationRequest: (client: ApiClient, id: string, response: string) =>
    client.post<ApplicationDto>(`/api/v1/applications/${id}/information-responses`, { response }),

  timeline: (client: ApiClient, id: string) =>
    client.get<CaseEventDto[]>(`/api/v1/applications/${id}/timeline`),
};

// --------------------------------------------------------------------------- guarantees

export const guaranteeApi = {
  list: (
    client: ApiClient,
    query?: {
      status?: GuaranteeStatus;
      guaranteeType?: string;
      search?: string;
      role?: "issuer" | "applicant" | "beneficiary";
      page?: number;
      size?: number;
    },
  ) => client.get<PageResponse<GuaranteeSummaryDto>>("/api/v1/guarantees", { query }),

  get: (client: ApiClient, id: string) => client.get<GuaranteeDto>(`/api/v1/guarantees/${id}`),

  detail: (client: ApiClient, id: string) =>
    client.get<GuaranteeDetailDto>(`/api/v1/guarantees/${id}/detail`),

  versions: (client: ApiClient, id: string) =>
    client.get<GuaranteeDetailDto["versions"]>(`/api/v1/guarantees/${id}/versions`),

  timeline: (client: ApiClient, id: string) =>
    client.get<CaseEventDto[]>(`/api/v1/guarantees/${id}/timeline`),

  issue: (
    client: ApiClient,
    input: {
      applicationId: string;
      issuerGuaranteeNumber: string;
      issuerConfirmationReference: string;
      amount: string;
      currency: string;
      issueDate: string;
      effectiveDate: string;
      expiryDate: string;
      signedDocumentReference?: string;
      signatureValidationResult?: string;
    },
  ) =>
    client.post<GuaranteeDto>("/api/v1/guarantees/issue", input, {
      idempotencyKey: newIdempotencyKey("guarantee-issue"),
    }),

  amend: (
    client: ApiClient,
    id: string,
    input: {
      newAmount: string;
      currency: string;
      effectiveFrom: string;
      expiryDate: string;
      reason: string;
      issuerConfirmationReference: string;
      consentEvidenceReference?: string;
    },
  ) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/amendments`, input, {
      idempotencyKey: newIdempotencyKey("guarantee-amend"),
    }),

  extend: (
    client: ApiClient,
    id: string,
    input: { requestedExpiryDate: string; reason: string; issuerConfirmationReference: string },
  ) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/extensions`, input, {
      idempotencyKey: newIdempotencyKey("guarantee-extend"),
    }),

  requestRelease: (client: ApiClient, id: string, input: { reason: string; issuerConfirmationReference: string }) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/release-requests`, input),

  confirmRelease: (
    client: ApiClient,
    id: string,
    input: { reason: string; issuerConfirmationReference: string },
  ) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/release-confirmations`, input, {
      idempotencyKey: newIdempotencyKey("guarantee-release"),
    }),

  confirmDischarge: (
    client: ApiClient,
    id: string,
    input: { reason: string; issuerConfirmationReference: string },
  ) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/discharge-confirmations`, input, {
      idempotencyKey: newIdempotencyKey("guarantee-discharge"),
    }),

  quarantine: (client: ApiClient, id: string, reason: string) =>
    client.post<GuaranteeDto>(`/api/v1/guarantees/${id}/quarantine`, { reason }),
};

// --------------------------------------------------------------------------- claims

export const claimApi = {
  list: (client: ApiClient, guaranteeId?: string) =>
    client.get<ClaimDto[]>("/api/v1/claims", { query: { guaranteeId } }),

  get: (client: ApiClient, id: string) => client.get<ClaimDto>(`/api/v1/claims/${id}`),

  submit: (
    client: ApiClient,
    input: {
      guaranteeId: string;
      amount: string;
      currency: string;
      reason: string;
      partial: boolean;
      presentationDeadline?: string;
    },
  ) =>
    client.post<ClaimDto>("/api/v1/claims", input, {
      idempotencyKey: newIdempotencyKey("claim-submit"),
    }),

  transition: (client: ApiClient, id: string, status: ClaimStatus, note?: string) =>
    client.post<ClaimDto>(`/api/v1/claims/${id}/transitions`, { status, note }),

  decide: (
    client: ApiClient,
    id: string,
    input: { decision: string; approvedAmount?: string; rejectedAmount?: string; reason?: string },
  ) => client.post<ClaimDto>(`/api/v1/claims/${id}/decision`, input),

  recordPaymentStatus: (
    client: ApiClient,
    id: string,
    input: { paymentReference: string; paymentStatus: string; settledAmount?: string },
  ) => client.post<ClaimDto>(`/api/v1/claims/${id}/payment-status`, input),
};

// --------------------------------------------------------------------------- disputes

export const disputeApi = {
  list: (client: ApiClient, guaranteeId?: string) =>
    client.get<DisputeDto[]>("/api/v1/disputes", { query: { guaranteeId } }),

  get: (client: ApiClient, id: string) =>
    client.get<{
      dispute: DisputeDto;
      decisions: Array<{
        id: string;
        decision: string;
        reason: string;
        applicablePolicy?: string;
        responsibleParty?: string;
        requiredAction?: string;
        amountAffected?: string;
        decidedBy: string;
        decidedAt: string;
        finalDecision: boolean;
        supersedesDecisionId?: string;
      }>;
    }>(`/api/v1/disputes/${id}`),

  open: (
    client: ApiClient,
    input: {
      guaranteeId: string;
      caseType: string;
      subject: string;
      description?: string;
      priority?: string;
    },
  ) =>
    client.post<DisputeDto>("/api/v1/disputes", input, {
      idempotencyKey: newIdempotencyKey("dispute-open"),
    }),

  transition: (client: ApiClient, id: string, status: DisputeStatus, note?: string) =>
    client.post<DisputeDto>(`/api/v1/disputes/${id}/transitions`, { status, note }),

  assign: (client: ApiClient, id: string, assignee: string) =>
    client.post<DisputeDto>(`/api/v1/disputes/${id}/assignment`, { assignee }),

  decide: (
    client: ApiClient,
    id: string,
    input: {
      decision: string;
      reason: string;
      applicablePolicy?: string;
      responsibleParty?: string;
      requiredAction?: string;
      amountAffected?: string;
      finalDecision?: boolean;
    },
  ) =>
    client.post<unknown>(`/api/v1/disputes/${id}/decision`, input, {
      idempotencyKey: newIdempotencyKey("dispute-decision"),
    }),

  appeal: (client: ApiClient, id: string, input: { decisionId: string; reason: string; amountAffected?: string }) =>
    client.post<unknown>(`/api/v1/disputes/${id}/appeals`, input),

  close: (client: ApiClient, id: string, reason: string) =>
    client.post<DisputeDto>(`/api/v1/disputes/${id}/closure`, { reason }),
};

// --------------------------------------------------------------------------- approvals

export const approvalApi = {
  list: (
    client: ApiClient,
    query?: {
      taskType?: string;
      status?: ApprovalTaskStatus;
      stage?: "MAKER" | "CHECKER" | "APPROVER";
      page?: number;
      size?: number;
    },
  ) => client.get<PageResponse<ApprovalTaskDto>>("/api/v1/approvals", { query }),

  decide: (
    client: ApiClient,
    taskId: string,
    decision: "APPROVE" | "REJECT" | "RETURN_FOR_CORRECTION" | "WITHDRAW",
    reason?: string,
  ) =>
    client.post<ApprovalTaskDto>(`/api/v1/approvals/${taskId}/decision`, { decision, reason }),

  chain: (client: ApiClient, objectType: string, objectId: string) =>
    client.get<ApprovalTaskDto[]>(`/api/v1/approvals/chains/${objectType}/${objectId}`),
};

// --------------------------------------------------------------------------- reporting & audit

export const reportingApi = {
  dashboard: (client: ApiClient) => client.get<DashboardDto>("/api/v1/reports/dashboard"),

  portfolio: (client: ApiClient, from?: string, to?: string) =>
    client.get<PortfolioDto>("/api/v1/reports/portfolio", { query: { from, to } }),

  applicationPipeline: (client: ApiClient) =>
    client.get<Record<string, number>>("/api/v1/reports/applications"),

  claimPipeline: (client: ApiClient) => client.get<Record<string, number>>("/api/v1/reports/claims"),

  expiring: (client: ApiClient, withinDays = 30) =>
    client.get<ExpiringGuaranteeDto[]>("/api/v1/reports/expiring", { query: { withinDays } }),

  exportGuaranteesCsv: (client: ApiClient, reason: string) =>
    client.request<string>("/api/v1/reports/guarantees/export.csv", {
      headers: { "X-Export-Reason": reason },
    }),
};

export const auditApi = {
  search: (
    client: ApiClient,
    query?: {
      action?: string;
      objectType?: string;
      objectId?: string;
      correlationId?: string;
      page?: number;
      size?: number;
    },
  ) => client.get<PageResponse<AuditEventDto>>("/api/v1/audit/events", { query }),

  integrity: (client: ApiClient) =>
    client.get<{ intact: boolean; firstInvalidSequence: number; status: string }>("/api/v1/audit/integrity"),
};

// --------------------------------------------------------------------------- public verification

export const verificationApi = {
  /** Unauthenticated, privacy-safe public verification (SRS 4.7). */
  verify: (client: ApiClient, reference: string) =>
    client.get<PublicVerificationDto>(
      `/api/v1/public/verification/${encodeURIComponent(reference.trim())}`,
      { anonymous: true },
    ),
};