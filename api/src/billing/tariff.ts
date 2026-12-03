import type { Pool, PoolClient } from "pg";
import { computeTariffAmount, roundMoney } from "./billing-state";

export interface FeeResolution {
  amount: number;
  currency: string;
  tariffId: string | null;
  tariffCode: string | null;
  tariffVersion: number | null;
  source: "TARIFF" | "LEGACY_RATE";
  note: string;
}

export async function resolveIssuanceFee(
  db: Pool | PoolClient,
  baseAmount: number,
  currency: string,
  asOf: string,
): Promise<FeeResolution> {
  const { rows } = await db.query<{
    id: string;
    code: string;
    version_no: number;
    calculation: string;
    rate_percent: string | null;
    flat_amount: string | null;
    min_amount: string | null;
    max_amount: string | null;
  }>(
    `SELECT id, code, version_no, calculation, rate_percent, flat_amount,
            min_amount, max_amount
     FROM tariff_schedule
     WHERE fee_type = 'ISSUANCE_EXCHANGE_FEE'
       AND status = 'ACTIVE'
       AND effective_from <= $1::date
       AND (effective_to IS NULL OR effective_to >= $1::date)
     ORDER BY (product_code IS NOT NULL) DESC, effective_from DESC, version_no DESC
     LIMIT 1`,
    [asOf],
  );
  const tariff = rows[0];
  if (!tariff) {
    return {
      amount: Math.max(250, roundMoney(baseAmount * 0.0005)),
      currency,
      tariffId: null,
      tariffCode: null,
      tariffVersion: null,
      source: "LEGACY_RATE",
      note: "No active issuance tariff; legacy 0.05% with 250 minimum applied.",
    };
  }
  const amount = computeTariffAmount(
    {
      calculation: tariff.calculation,
      ratePercent:
        tariff.rate_percent == null ? null : Number(tariff.rate_percent),
      flatAmount: tariff.flat_amount == null ? null : Number(tariff.flat_amount),
      minAmount: tariff.min_amount == null ? null : Number(tariff.min_amount),
      maxAmount: tariff.max_amount == null ? null : Number(tariff.max_amount),
    },
    baseAmount,
  );
  return {
    amount,
    currency,
    tariffId: tariff.id,
    tariffCode: tariff.code,
    tariffVersion: tariff.version_no,
    source: "TARIFF",
    note: `Tariff ${tariff.code} v${tariff.version_no} (${tariff.calculation}).`,
  };
}
