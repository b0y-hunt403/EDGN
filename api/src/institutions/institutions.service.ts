import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PG_POOL } from "../database";
import { CreateInstitutionDto } from "./create-institution.dto";

const INITIAL_ROLE_BY_TYPE: Record<string, string> = {
  APPLICANT_ORGANIZATION: "APPLICANT",
  BENEFICIARY: "BENEFICIARY_OFFICER",
  ISSUER: "INSTITUTION_ADMIN",
};

@Injectable()
export class InstitutionsService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async register(input: CreateInstitutionDto) {
    const code =
      input.code?.trim().toUpperCase() ||
      `PENDING-${Date.now().toString(36).toUpperCase()}`;
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `INSERT INTO institution
           (code, legal_name, trading_name, institution_type, status, registration_number,
            tin, licence_reference, contact_email, contact_phone, country_code, region, city, address)
         VALUES ($1,$2,$3,$4,'PENDING_VERIFICATION',$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING id, code, status, created_at`,
        [
          code,
          input.legalName.trim(),
          input.tradingName?.trim() || null,
          input.institutionType,
          input.registrationNumber?.trim() || null,
          input.tin?.trim() || null,
          input.licenceReference?.trim() || null,
          input.contactEmail.trim().toLowerCase(),
          input.contactPhone?.trim() || null,
          input.countryCode?.trim().toUpperCase().slice(0, 3) || "ETH",
          input.region?.trim() || null,
          input.city?.trim() || null,
          input.address?.trim() || null,
        ],
      );

      let administrator: { email: string; status: string; created: boolean } | null = null;
      if (input.administrator) {
        const resolvedName =
          input.administrator.fullName?.trim() ||
          [input.administrator.firstName, input.administrator.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();
        if (resolvedName.length < 2) {
          throw new BadRequestException({
            code: "VALIDATION_FAILED",
            detail: "Enter the representative's first and last name.",
          });
        }
        const passwordHash = await bcrypt.hash(input.administrator.password, 10);
        const userResult = await client.query(
          `INSERT INTO platform_user
             (email, password_hash, full_name, job_title, phone, status, role_code, institution_id)
           VALUES ($1,$2,$3,$4,$5,'PENDING','PENDING_ONBOARDING',$6)
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [
            input.administrator.email.trim().toLowerCase(),
            passwordHash,
            resolvedName,
            input.administrator.position?.trim() || "Authorized Representative",
            input.administrator.phone?.trim() || null,
            rows[0].id,
          ],
        );
        if ((userResult.rowCount ?? 0) === 0) {
          throw new ConflictException({
            code: "DUPLICATE_ADMINISTRATOR_EMAIL",
            detail:
              "The primary contact email is already registered. Use a different address or contact the platform operator.",
          });
        }
        administrator = {
          email: input.administrator.email.trim().toLowerCase(),
          status: "PENDING",
          created: true,
        };
      }

      await client.query(
        `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
         VALUES ($1,'INSTITUTION_REGISTERED','institution',$2,$3)`,
        [
          input.administrator?.email?.trim().toLowerCase() ??
            input.contactEmail.trim().toLowerCase(),
          rows[0].id,
          `${input.legalName.trim()} (${input.institutionType}) registered pending verification`,
        ],
      );

      await client.query("COMMIT");
      return {
        ...rows[0],
        administrator,
        message:
          "Registration recorded. The institution and its administrator remain pending until verification and approval are complete.",
      };
    } catch (error) {
      await client.query("ROLLBACK");
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: "DUPLICATE_REFERENCE",
          detail:
            "An institution with this registration code already exists. Use a different code or contact the platform operator.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async list(status?: string, type?: string) {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (status) {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }
    if (type) {
      values.push(type);
      conditions.push(`institution_type = $${values.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await this.pool.query(
      `SELECT id, code, legal_name, trading_name, institution_type, status,
              registration_number, tin, contact_email, contact_phone, country_code, region, city, created_at
       FROM institution
       ${where}
       ORDER BY created_at DESC
       LIMIT 200`,
      values,
    );
    return { content: rows, totalElements: rows.length };
  }

  async listActiveIssuers() {
    const { rows } = await this.pool.query(
      `SELECT id, code, legal_name, trading_name, city, region
       FROM institution
       WHERE institution_type = 'ISSUER' AND status = 'ACTIVE'
       ORDER BY legal_name ASC`,
    );
    return { content: rows, totalElements: rows.length };
  }

  async changeStatus(
    id: string,
    status: "ACTIVE" | "SUSPENDED" | "REJECTED" | "PENDING_VERIFICATION",
    reason: string | undefined,
    actorEmail: string,
  ) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{
        id: string;
        code: string;
        legal_name: string;
        institution_type: string;
        status: string;
      }>(
        `UPDATE institution
         SET status = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, code, legal_name, institution_type, status`,
        [id, status],
      );
      if (!rows[0]) {
        throw new NotFoundException({
          code: "NOT_FOUND",
          detail: "Institution not found.",
        });
      }

      if (status === "ACTIVE") {
        const defaultRole =
          INITIAL_ROLE_BY_TYPE[rows[0].institution_type] ?? "APPLICANT";
        await client.query(
          `UPDATE platform_user
           SET status = 'ACTIVE',
               role_code = CASE WHEN role_code = 'PENDING_ONBOARDING' THEN $2 ELSE role_code END,
               updated_at = now()
           WHERE institution_id = $1 AND status = 'PENDING'`,
          [id, defaultRole],
        );
      } else if (status === "SUSPENDED" || status === "REJECTED") {
        await client.query(
          `UPDATE platform_user
           SET status = $2, updated_at = now()
           WHERE institution_id = $1`,
          [id, status === "REJECTED" ? "REJECTED" : "SUSPENDED"],
        );
      }

      await client.query(
        `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
         VALUES ($1,$2,'institution',$3,$4)`,
        [
          actorEmail,
          `INSTITUTION_${status}`,
          id,
          `${rows[0].legal_name} (${rows[0].code}) -> ${status}${reason ? `: ${reason}` : ""}`,
        ],
      );

      await client.query("COMMIT");
      return {
        acknowledged: true,
        id: rows[0].id,
        code: rows[0].code,
        status: rows[0].status,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}
