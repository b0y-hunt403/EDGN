import { ConflictException } from "@nestjs/common";

export const FRAUD_ALERT_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["TRIAGED", "FALSE_POSITIVE", "CLOSED"],
  TRIAGED: ["INVESTIGATING", "ESCALATED", "FALSE_POSITIVE", "CLOSED"],
  INVESTIGATING: ["ESCALATED", "CONFIRMED", "FALSE_POSITIVE", "CLOSED"],
  ESCALATED: ["INVESTIGATING", "CONFIRMED", "FALSE_POSITIVE", "CLOSED"],
  CONFIRMED: ["CLOSED"],
  FALSE_POSITIVE: ["CLOSED"],
  CLOSED: [],
};

export const FRAUD_CLOSING_STATUSES = ["CONFIRMED", "FALSE_POSITIVE", "CLOSED"] as const;

export function assertFraudAlertTransition(current: string, target: string): void {
  if (current === target) {
    throw new ConflictException({
      code: "SAME_FRAUD_STATUS",
      detail: `The alert is already ${target}.`,
    });
  }
  const allowed = FRAUD_ALERT_TRANSITIONS[current] ?? [];
  if (!allowed.includes(target)) {
    throw new ConflictException({
      code: "INVALID_FRAUD_TRANSITION",
      detail: `An alert in ${current} cannot move to ${target}.`,
    });
  }
}

export function isFraudClosingStatus(status: string): boolean {
  return (FRAUD_CLOSING_STATUSES as readonly string[]).includes(status);
}
