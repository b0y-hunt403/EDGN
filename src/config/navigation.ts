import {
  Archive,
  BadgeCheck,
  Banknote,
  Building2,
  ChartNoAxesCombined,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  FileClock,
  FileLock2,
  FileSearch,
  FileSignature,
  GitBranch,
  Landmark,
  LayoutDashboard,
  MessagesSquare,
  Network,
  PlugZap,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  UserRoundCog,
  Users,
  Webhook,
} from "lucide-react";
import type { DemoRoleId, NavItem, NavSection } from "@/types";

function buildMonitoringChildren(baseHref: string): NavItem[] {
  return [
    { label: "All Guarantees", href: baseHref, icon: ShieldCheck },
    { label: "Bid Guarantee", href: `${baseHref}/BID_GUARANTEE`, icon: ShieldCheck },
    { label: "Performance Guarantee", href: `${baseHref}/PERFORMANCE_GUARANTEE`, icon: ShieldCheck },
    { label: "Advance Payment Guarantee", href: `${baseHref}/ADVANCE_PAYMENT_GUARANTEE`, icon: ShieldCheck },
    { label: "Retention Guarantee", href: `${baseHref}/RETENTION_GUARANTEE`, icon: ShieldCheck },
    { label: "Payment Guarantee", href: `${baseHref}/PAYMENT_GUARANTEE`, icon: ShieldCheck },
    { label: "Suppliers' Credit Guarantee", href: `${baseHref}/SUPPLIERS_CREDIT_GUARANTEE`, icon: ShieldCheck },
    { label: "Customs Duty Guarantee", href: `${baseHref}/CUSTOMS_DUTY_GUARANTEE`, icon: ShieldCheck },
    { label: "Customs Dispute Guarantee", href: `${baseHref}/CUSTOMS_DISPUTE_GUARANTEE`, icon: ShieldCheck },
    { label: "Loan / Credit Guarantee", href: `${baseHref}/LOAN_CREDIT_GUARANTEE`, icon: ShieldCheck },
    { label: "Shipping / Steamer's Guarantee", href: `${baseHref}/SHIPPING_STEAMER_GUARANTEE`, icon: ShieldCheck },
    { label: "Foreign Bank Guarantee", href: `${baseHref}/FOREIGN_BANK_GUARANTEE`, icon: ShieldCheck },
    { label: "Other Contract Guarantee", href: `${baseHref}/OTHER_CONTRACT_GUARANTEE`, icon: ShieldCheck },
  ];
}

export const navigation: Record<DemoRoleId, NavSection[]> = {
  applicant: [
    {
      label: "Workspace",
      items: [
        { label: "Dashboard", href: "/applicant", icon: LayoutDashboard },
        {
          label: "New guarantee",
          href: "/applicant/applications/new",
          icon: FileCheck2,
        },
        {
          label: "Guarantees",
          href: "/applicant/guarantees",
          icon: ShieldCheck,
        },
        {
          label: "Documents",
          href: "/applicant/documents",
          icon: Archive,
        },
      ],
    },
    {
      label: "Lifecycle",
      items: [
        { label: "Requests", href: "/applicant/requests", icon: GitBranch },
        { label: "Claims", href: "/applicant/claims", icon: ReceiptText },
        {
          label: "Disputes",
          href: "/applicant/disputes",
          icon: MessagesSquare,
        },
      ],
    },
  ],
  beneficiary: [
    {
      label: "Workspace",
      items: [
        { label: "Dashboard", href: "/beneficiary", icon: LayoutDashboard },
        {
          label: "My Guarantees",
          href: "/beneficiary/guarantees",
          icon: ShieldCheck,
        },
        {
          label: "Claims",
          href: "/beneficiary/claims",
          icon: ReceiptText,
        },
        {
          label: "Documents",
          href: "/beneficiary/documents",
          icon: Archive,
        },
      ],
    },
  ],
  "bank-admin": [
    {
      label: "Overview",
      items: [
        { label: "Dashboard", href: "/bank", icon: LayoutDashboard },
      ],
    },
    {
      label: "Guarantee Management",
      items: [
        { label: "All Guarantees", href: "/bank/admin/guarantees", icon: ShieldCheck },
        { label: "Pending Actions", href: "/bank/admin/pending", icon: ClipboardCheck },
        {
          label: "Guarantee Monitoring",
          href: "/bank/admin/monitoring",
          icon: ChartNoAxesCombined,
          children: buildMonitoringChildren("/bank/admin/monitoring"),
        },
        { label: "Cash Margin", href: "/bank/cash-margin", icon: Banknote, module: "cashmargin", permission: "read" },
        { label: "Legal Holds", href: "/bank/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/bank/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
    {
      label: "Claims",
      items: [
        { label: "All Claims", href: "/bank/claims", icon: ReceiptText },
      ],
    },
    {
      label: "User Management",
      items: [
        { label: "Users", href: "/bank/admin/users", icon: Users },
        { label: "Roles & Permissions", href: "/bank/admin/roles", icon: UserRoundCog },
      ],
    },
    {
      label: "Bank Configuration",
      items: [
        { label: "Bank Branches", href: "/bank/admin/branches", icon: Network },
        { label: "Approval Matrix", href: "/bank/admin/approval-matrix", icon: GitBranch },
        { label: "SLA Rules", href: "/bank/admin/sla", icon: Clock3 },
        { label: "Reports", href: "/bank/reports", icon: ChartNoAxesCombined },
      ],
    },
  ],
  "bank-maker": [
    {
      label: "Workspace",
      items: [
        { label: "Dashboard", href: "/bank", icon: LayoutDashboard },
        { label: "My Guarantees", href: "/bank/my-guarantees", icon: ShieldCheck },
        { label: "Create Guarantee", href: "/bank/create", icon: FileCheck2 },
        { label: "Drafts", href: "/bank/drafts", icon: FileClock },
        { label: "All Claims", href: "/bank/claims", icon: ReceiptText },
        { label: "Cash Margin", href: "/bank/cash-margin", icon: Banknote, module: "cashmargin", permission: "read" },
        { label: "Legal Holds", href: "/bank/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/bank/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
  ],
  "bank-checker": [
    {
      label: "Review Desk",
      items: [
        { label: "Dashboard", href: "/bank", icon: LayoutDashboard },
        { label: "Pending Reviews", href: "/bank/pending-reviews", icon: ClipboardCheck },
        { label: "Guarantees", href: "/bank/registry", icon: ShieldCheck },
        { label: "All Claims", href: "/bank/claims", icon: ReceiptText },
        { label: "Cash Margin", href: "/bank/cash-margin", icon: Banknote, module: "cashmargin", permission: "read" },
        { label: "Legal Holds", href: "/bank/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/bank/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
  ],
  "bank-approver": [
    {
      label: "Approval Desk",
      items: [
        { label: "Dashboard", href: "/bank", icon: LayoutDashboard },
        { label: "Pending Approvals", href: "/bank/pending-approvals", icon: BadgeCheck },
        { label: "Digital Signatures", href: "/bank/signatures", icon: FileSignature },
        { label: "Guarantees", href: "/bank/registry", icon: ShieldCheck },
        { label: "All Claims", href: "/bank/claims", icon: ReceiptText },
        { label: "Cash Margin", href: "/bank/cash-margin", icon: Banknote, module: "cashmargin", permission: "read" },
        { label: "Legal Holds", href: "/bank/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/bank/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
  ],
  regulator: [
    {
      label: "Oversight",
      items: [
        { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
        { label: "Organizations", href: "/admin/organizations", icon: Building2 },
        {
          label: "Guarantee Monitoring",
          href: "/admin/monitoring",
          icon: ChartNoAxesCombined,
          children: buildMonitoringChildren("/admin/monitoring"),
        },
        { label: "All Claims", href: "/admin/claims", icon: ReceiptText },
        { label: "Legal Holds", href: "/admin/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/admin/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
    {
      label: "Assurance",
      items: [
        { label: "Audit logs", href: "/admin/audit", icon: ScrollText },
        { label: "Reports", href: "/admin/reports", icon: ChartNoAxesCombined },
        { label: "Integrations", href: "/admin/integrations", icon: PlugZap },
      ],
    },
  ],
  support: [
    {
      label: "Support Desk",
      items: [
        { label: "Support overview", href: "/admin/support", icon: LayoutDashboard },
        { label: "All tickets", href: "/admin/support/tickets", icon: MessagesSquare },
        { label: "Create ticket", href: "/admin/support/new", icon: FileCheck2 },
      ],
    },
    {
      label: "Assistance",
      items: [
        { label: "Institution onboarding", href: "/admin/support/onboarding", icon: Building2 },
        { label: "Account access", href: "/admin/support/access", icon: Users },
        { label: "Integrations", href: "/admin/integrations", icon: PlugZap },
        { label: "Audit history", href: "/admin/audit", icon: ScrollText },
      ],
    },
  ],
  finance: [
    {
      label: "Finance",
      items: [
        { label: "Finance overview", href: "/admin/finance", icon: LayoutDashboard },
        { label: "Financial transactions", href: "/admin/finance/transactions", icon: ReceiptText },
        { label: "Registration fees", href: "/admin/finance/registration-fees", icon: Banknote },
        { label: "Service fees", href: "/admin/finance/service-fees", icon: Banknote },
        { label: "Processing fees", href: "/admin/finance/processing-fees", icon: Banknote },
        { label: "Tariff management", href: "/admin/finance/tariffs", icon: GitBranch },
        { label: "Refunds & reversals", href: "/admin/finance/refunds", icon: FileClock },
        { label: "Settlements", href: "/admin/finance/settlements", icon: Landmark },
        { label: "Reconciliation", href: "/admin/finance/reconciliation", icon: FileSearch },
        { label: "Financial reports", href: "/admin/finance/reports", icon: ChartNoAxesCombined },
        { label: "Audit history", href: "/admin/audit", icon: ScrollText },
      ],
    },
  ],
  "super-admin": [
    {
      label: "Platform",
      items: [
        { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
        { label: "Organizations", href: "/admin/organizations", icon: Building2 },
        { label: "Users", href: "/admin/users", icon: Users },
        { label: "Banks", href: "/admin/banks", icon: Landmark },
        {
          label: "Guarantee Monitoring",
          href: "/admin/monitoring",
          icon: ChartNoAxesCombined,
          children: buildMonitoringChildren("/admin/monitoring"),
        },
        { label: "All Claims", href: "/admin/claims", icon: ReceiptText },
        { label: "Legal Holds", href: "/admin/legal-holds", icon: FileLock2, module: "legalhold", permission: "read" },
        { label: "Evidence", href: "/admin/evidence", icon: FileSearch, module: "evidence", permission: "read" },
      ],
    },
    {
      label: "Bank Configuration",
      items: [
        { label: "Bank Branches", href: "/admin/branches", icon: Network, permission: "read", badge: "View/Review", module: "branches" },
        { label: "Approval Matrix", href: "/admin/approvals", icon: GitBranch, permission: "read", badge: "View/Review", module: "approvalMatrix" },
        { label: "SLA Rules", href: "/admin/sla", icon: Clock3, permission: "read", badge: "View/Review", module: "slaRules" },
      ],
    },
    {
      label: "Oversight",
      items: [
        { label: "Integrations", href: "/admin/integrations", icon: PlugZap },
        { label: "Webhook deliveries", href: "/admin/webhooks", icon: Webhook },
        { label: "Audit logs", href: "/admin/audit", icon: ScrollText },
        { label: "Reports", href: "/admin/reports", icon: ChartNoAxesCombined },
      ],
    },
  ],
};