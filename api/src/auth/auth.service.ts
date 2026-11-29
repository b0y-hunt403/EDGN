import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PG_POOL } from "../database";
import type { UpdateProfileDto } from "./login.dto";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  job_title: string | null;
  phone: string | null;
  status: string;
  role_code: string;
  institution_id: string | null;
  institution_name: string | null;
  institution_type: string | null;
  institution_status: string | null;
}

export interface UserView {
  id: string;
  email: string;
  fullName: string;
  jobTitle: string | null;
  phone: string | null;
  status: string;
  roleCode: string;
  roles: string[];
  permissions: string[];
  institutionId: string | null;
  institutionName: string | null;
  institutionType: string | null;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: UserView;
}

const USER_SELECT = `
  SELECT u.id, u.email, u.password_hash, u.full_name, u.job_title, u.phone,
         u.status, u.role_code, u.institution_id,
         i.legal_name AS institution_name,
         i.institution_type,
         i.status AS institution_status
  FROM platform_user u
  LEFT JOIN institution i ON i.id = u.institution_id
`;

// A valid bcrypt hash used only to equalize timing when the email/phone is unknown.
const DUMMY_HASH = "$2b$10$lK/OEoCV0b8igF6P5GqL2OJFk.F1md7vUUpxPMG2Vd.NYY88LF2Qu";

function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("251") && digits.length >= 12) return digits.slice(3);
  if (digits.startsWith("0") && digits.length >= 10) return digits.slice(1);
  return digits;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly jwt: JwtService,
  ) {}

  async login(
    input: { email?: string; phone?: string; identifier?: string },
    password: string,
  ): Promise<LoginResponse> {
    const raw = (input.identifier ?? input.email ?? input.phone ?? "").trim();
    if (!raw) {
      throw new BadRequestException({
        code: "VALIDATION_FAILED",
        detail: "Enter your work email address or phone number.",
      });
    }

    const isPhone = /^\+?\d[\d\s-]{6,}$/.test(raw);
    const { rows } = !isPhone
      ? await this.pool.query<UserRow>(
          `${USER_SELECT}
           WHERE lower(u.email) = $1
              OR split_part(lower(u.email), '@', 1) = $1
           LIMIT 1`,
          [raw.toLowerCase()],
        )
      : await this.pool.query<UserRow>(
          `${USER_SELECT}
           WHERE u.phone IS NOT NULL
             AND (
               regexp_replace(u.phone, '[^0-9]', '', 'g') = $1
               OR right(regexp_replace(u.phone, '[^0-9]', '', 'g'), 9) = $2
             )
           LIMIT 1`,
          [raw.replace(/\D/g, ""), normalizePhoneDigits(raw)],
        );

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(
      password,
      user?.password_hash ?? DUMMY_HASH,
    );

    if (!user || !passwordMatches) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        detail: isPhone
          ? "Phone number or password is incorrect."
          : "Email/username or password is incorrect.",
      });
    }
    if (user.status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "ACCOUNT_NOT_ACTIVE",
        detail:
          user.status === "PENDING"
            ? "Your account is awaiting verification and approval."
            : "Your account is not active. Contact your platform administrator.",
      });
    }
    if (user.institution_status && user.institution_status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "INSTITUTION_NOT_ACTIVE",
        detail:
          "Your institution is not active yet. Access is enabled after verification and approval.",
      });
    }

    await this.pool.query(
      "UPDATE platform_user SET last_login_at = now(), updated_at = now() WHERE id = $1",
      [user.id],
    );
    await this.pool.query(
      `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
       VALUES ($1,'USER_SIGNED_IN','platform_user',$2,$3)`,
      [user.email, user.id, `Signed in (${isPhone ? "phone" : "email/username"})`],
    );

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role_code,
      institutionId: user.institution_id,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: 8 * 60 * 60,
      user: mapUser(user),
    };
  }

  async me(userId: string): Promise<UserView> {
    const { rows } = await this.pool.query<UserRow>(
      `${USER_SELECT} WHERE u.id = $1 LIMIT 1`,
      [userId],
    );
    if (!rows[0]) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        detail: "The account no longer exists.",
      });
    }
    return mapUser(rows[0]);
  }

  async updateProfile(userId: string, patch: UpdateProfileDto): Promise<UserView> {
    const { rows } = await this.pool.query<{ id: string }>(
      `UPDATE platform_user
       SET full_name = COALESCE($2, full_name),
           job_title = COALESCE($3, job_title),
           phone = COALESCE($4, phone),
           updated_at = now()
       WHERE id = $1
       RETURNING id`,
      [
        userId,
        patch.fullName?.trim() || null,
        patch.jobTitle?.trim() || null,
        patch.phone?.trim() || null,
      ],
    );
    if (!rows[0]) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        detail: "The account no longer exists.",
      });
    }
    return this.me(userId);
  }

  async forgotPassword(identifier: string): Promise<{ acknowledged: boolean; message: string }> {
    const trimmed = identifier.trim();
    const isPhone = /^\+?\d[\d\s-]{6,}$/.test(trimmed);
    const { rows } = !isPhone
      ? await this.pool.query<{ id: string; email: string }>(
          `SELECT id, email FROM platform_user
           WHERE lower(email) = $1
              OR split_part(lower(email), '@', 1) = $1
           LIMIT 1`,
          [trimmed.toLowerCase()],
        )
      : await this.pool.query<{ id: string; email: string }>(
          `SELECT id, email FROM platform_user
           WHERE phone IS NOT NULL
             AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 9) = $1
           LIMIT 1`,
          [normalizePhoneDigits(trimmed)],
        );

    if (rows[0]) {
      await this.pool.query(
        `INSERT INTO audit_event (actor_email, action, entity_type, entity_id, detail)
         VALUES ($1,'PASSWORD_RESET_REQUESTED','platform_user',$2,'Credential recovery requested')`,
        [rows[0].email, rows[0].id],
      );
    }

    return {
      acknowledged: true,
      message:
        "If an active account matches the submitted email or phone number, password reset instructions have been queued via your institution's identity administrator.",
    };
  }
}

function mapUser(row: UserRow): UserView {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    jobTitle: row.job_title,
    phone: row.phone,
    status: row.status,
    roleCode: row.role_code,
    roles: [row.role_code],
    permissions: [],
    institutionId: row.institution_id,
    institutionName: row.institution_name,
    institutionType: row.institution_type,
  };
}
