import { ConflictException } from "@nestjs/common";

export const SUPPORT_TICKET_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["ASSIGNED", "IN_PROGRESS", "ESCALATED", "RESOLVED", "CLOSED"],
  ASSIGNED: ["IN_PROGRESS", "WAITING_FOR_USER", "ESCALATED", "RESOLVED", "CLOSED"],
  IN_PROGRESS: ["WAITING_FOR_USER", "ESCALATED", "RESOLVED", "CLOSED"],
  WAITING_FOR_USER: ["IN_PROGRESS", "ESCALATED", "RESOLVED", "CLOSED"],
  ESCALATED: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
};

export const SUPPORT_TERMINAL_STATES = new Set(["RESOLVED", "CLOSED"]);

export function assertSupportTransition(current: string, target: string): void {
  if (current === target) return;
  const allowed = SUPPORT_TICKET_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_SUPPORT_TRANSITION",
      detail: `A support ticket in ${current} cannot move to ${target}.`,
    });
  }
}

export function isSupportTicketStatus(status: string): boolean {
  return Object.prototype.hasOwnProperty.call(SUPPORT_TICKET_TRANSITIONS, status);
}

export function deriveSupportPriority(
  category: string,
  requested?: string | null,
): string {
  if (requested) return requested.toUpperCase();
  switch (category.toUpperCase()) {
    case "INCIDENT":
      return "URGENT";
    case "ACCOUNT_ACCESS":
    case "INTEGRATION":
    case "FINANCIAL":
      return "HIGH";
    case "ONBOARDING":
    case "BRANCH":
      return "NORMAL";
    default:
      return "NORMAL";
  }
}
