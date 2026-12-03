import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Pool } from "pg";
import { AuditService } from "../common/audit.service";
import { NotificationService } from "../common/notification.service";
import { permissionsForRole } from "../common/permissions";
import { PG_POOL } from "../database";
import { MailDeliveryService } from "./mail-delivery.service";
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  RegisterApplicantDto,
  ServiceTokenDto,
  UpdateProfileDto,
} from "./login.dto";
import { hashPassword, verifyPassword } from "./password.util";
import {
  buildTotpUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateTotpSecret,
  verifyTotpCode,
} from "./totp.util";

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
  tenant_id: string | null;
  institution_name: string | null;
  institution_short_name: string | null;
  institution_code: string | null;
  institution_type: string | null;
  institution_status: string | null;
  institution_registration_number: string | null;
  institution_logo_url: string | null;
  branch_id: string | null;
  branch_name: string | null;
  email_verified: boolean;
  phone_verified: boolean;
  mfa_required: boolean;
  mfa_enabled: boolean | null;
  failed_login_count: number;
  locked_until: Date | null;
  avatar_document_id: string | null;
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
  tenantId: string | null;
  institutionName: string | null;
  institutionShortName: string | null;
  institutionCode: string | null;
  institutionType: string | null;
  institutionStatus: string | null;
  institutionRegistrationNumber: string | null;
  institutionLogoUrl: string | null;
  branchId: string | null;
  branchName: string | null;
  emailVerified: boolean;
  mfaEnabled: boolean;
  avatarUrl: string | null;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  mfaRequired?: false;
  user: UserView;
}

export interface MfaChallengeResponse {
  mfaRequired: true;
  challengeToken: string;
  expiresIn: number;
  method: "TOTP";
}

const USER_SELECT = `
  SELECT u.id, u.email, u.password_hash, u.full_name, u.job_title, u.phone,
         u.status, u.role_code, u.institution_id, ub.branch_id,
         i.tenant_id,
         i.legal_name AS institution_name,
         i.trading_name AS institution_short_name,
         i.code AS institution_code,
         i.institution_type,
         i.status AS institution_status,
         i.registration_number AS institution_registration_number,
         i.logo_url AS institution_logo_url,
         ub.branch_name,
         u.email_verified, u.phone_verified, u.mfa_required,
         m.enabled AS mfa_enabled,
         u.failed_login_count, u.locked_until, u.avatar_document_id
  FROM platform_user u
  LEFT JOIN institution i ON i.id = u.institution_id
  LEFT JOIN LATERAL (
    SELECT bm.branch_id, b.name AS branch_name
    FROM branch_membership bm
    JOIN institution_branch b ON b.id = bm.branch_id
    WHERE bm.user_id = u.id AND bm.status = 'ACTIVE'
    ORDER BY bm.is_primary DESC, bm.created_at ASC
    LIMIT 1
  ) ub ON TRUE
  LEFT JOIN mfa_enrollment m ON m.user_id = u.id
`;

const DUMMY_ARGON2_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$8sB3Y2m+f3nV1t7z7g9Y1Q$h9J5p7x2N1q8V6t4R3w1Z0y9X8c7V6b5N4m3K2j1H0g";

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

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
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly mailer: MailDeliveryService,
  ) {}

  private accessTtlSeconds(): number {
    return Number(this.config.get<string>("ACCESS_TOKEN_TTL_SECONDS") ?? 900);
  }

  private refreshTtlDays(): number {
    return Number(this.config.get<string>("REFRESH_TOKEN_TTL_DAYS") ?? 7);
  }

  private jwtSecret(): string {
    return this.config.getOrThrow<string>("JWT_SECRET");
  }

  async registerApplicant(input: RegisterApplicantDto, correlationId?: string) {
    const email = input.email.trim().toLowerCase();
    const fullName = `${input.firstName.trim()} ${input.lastName.trim()}`.trim();
    const orgName =
      input.organizationName?.trim() || `${fullName} (Individual Applicant)`;
    const code = `APP-${Date.now().toString(36).toUpperCase()}`;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const existing = await client.query(
        "SELECT id FROM platform_user WHERE lower(email) = $1 LIMIT 1",
        [email],
      );
      if (existing.rows[0]) {
        throw new ConflictException({
          code: "DUPLICATE_EMAIL",
          detail: "An account with this email address already exists.",
        });
      }

      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenant (code, name, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING id`,
        [code, orgName],
      );
      const tenantId = tenantRes.rows[0].id;

      const instRes = await client.query<{ id: string }>(
        `INSERT INTO institution
           (tenant_id, code, legal_name, institution_type, status, registration_number, tin,
            contact_email, contact_phone, city, address)
         VALUES ($1,$2,$3,'APPLICANT_ORGANIZATION','PENDING_VERIFICATION',$4,$5,$6,$7,$8,$9)
         RETURNING id`,
        [
          tenantId,
          code,
          orgName,
          input.registrationNumber?.trim() || null,
          input.tin?.trim() || null,
          email,
          input.phone.trim(),
          input.city?.trim() || "Addis Ababa",
          input.address?.trim() || null,
        ],
      );
      const institutionId = instRes.rows[0].id;

      await client.query(
        `INSERT INTO institution_onboarding (institution_id, stage, checklist_json)
         VALUES ($1, 'REGISTRATION_SUBMITTED', $2::jsonb)`,
        [
          institutionId,
          JSON.stringify({ registrationSubmitted: true, documentsVerified: false }),
        ],
      );

      const passwordHash = await hashPassword(input.password);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO platform_user
           (email, password_hash, full_name, job_title, phone, status, role_code, institution_id, email_verified)
         VALUES ($1,$2,$3,'Applicant Representative',$4,'PENDING','APPLICANT',$5,FALSE)
         RETURNING id`,
        [email, passwordHash, fullName, input.phone.trim(), institutionId],
      );
      const userId = userRes.rows[0].id;

      const roleRes = await client.query<{ id: string }>(
        "SELECT id FROM role WHERE code = 'APPLICANT' LIMIT 1",
      );
      if (roleRes.rows[0]) {
        await client.query(
          `INSERT INTO institutional_membership (user_id, institution_id, tenant_id, role_id, status, is_primary)
           VALUES ($1,$2,$3,$4,'PENDING',TRUE)
           ON CONFLICT DO NOTHING`,
          [userId, institutionId, tenantId, roleRes.rows[0].id],
        );
      }

      const rawToken = randomBytes(24).toString("hex");
      await client.query(
        `INSERT INTO verification_token (user_id, channel, token_hash, expires_at)
         VALUES ($1, 'EMAIL', $2, now() + interval '24 hours')`,
        [userId, sha256Hex(rawToken)],
      );

      await this.audit.record(
        {
          actorEmail: email,
          actorUserId: userId,
          institutionId,
          tenantId,
          action: "APPLICANT_REGISTERED",
          entityType: "platform_user",
          entityId: userId,
          detail: `Applicant registration queued (${code})`,
          correlationId,
          resultingState: "PENDING",
        },
        client,
      );

      await client.query("COMMIT");

      const appBase = this.config.get<string>("APP_BASE_URL") ?? "http://localhost:3000";
      const dispatch = await this.mailer.sendTransactionalEmail({
        to: email,
        subject: "NGELP — Verify your email address",
        textBody: `Verify your NGELP account at: ${appBase}/login?verifyToken=${rawToken}`,
        correlationId,
      });

      return {
        acknowledged: true,
        reference: code,
        userId,
        institutionId,
        status: "PENDING",
        emailDeliveryMode: dispatch.mode,
        verificationToken: dispatch.mode === "NOT_CONFIGURED" ? rawToken : undefined,
        message:
          "Applicant account created and queued for email verification and institutional activation.",
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async login(
    input: { email?: string; phone?: string; identifier?: string; mfaCode?: string },
    password: string,
    meta: { ip?: string; userAgent?: string; correlationId?: string } = {},
  ): Promise<LoginResponse | MfaChallengeResponse> {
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

    if (user?.locked_until && user.locked_until.getTime() > Date.now()) {
      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.id,
        institutionId: user.institution_id,
        action: "LOGIN_BLOCKED_LOCKOUT",
        entityType: "platform_user",
        entityId: user.id,
        detail: "Login blocked due to temporary failed-attempt lockout",
        correlationId: meta.correlationId,
        authorizationOutcome: "DENIED",
      });
      throw new ForbiddenException({
        code: "ACCOUNT_LOCKED",
        detail:
          "Too many failed login attempts. Your account is temporarily locked. Try again later or contact your administrator.",
      });
    }

    const verification = await verifyPassword(
      password,
      user?.password_hash ?? DUMMY_ARGON2_HASH,
    );

    if (!user || !verification.valid) {
      if (user) {
        const nextCount = (user.failed_login_count ?? 0) + 1;
        const shouldLock = nextCount >= MAX_FAILED_LOGINS;
        await this.pool.query(
          `UPDATE platform_user
           SET failed_login_count = $2,
               locked_until = CASE WHEN $3::boolean THEN now() + ($4 || ' minutes')::interval ELSE locked_until END,
               updated_at = now()
           WHERE id = $1`,
          [user.id, nextCount, shouldLock, String(LOCKOUT_MINUTES)],
        );
        await this.audit.record({
          actorEmail: user.email,
          actorUserId: user.id,
          institutionId: user.institution_id,
          action: shouldLock ? "LOGIN_FAILED_LOCKED" : "LOGIN_FAILED",
          entityType: "platform_user",
          entityId: user.id,
          detail: `Failed password verification (attempt ${nextCount})`,
          correlationId: meta.correlationId,
          authorizationOutcome: "DENIED",
        });
      }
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
            : "Your account is suspended or inactive. Contact your administrator.",
      });
    }
    if (user.institution_status && user.institution_status !== "ACTIVE") {
      throw new ForbiddenException({
        code: "INSTITUTION_NOT_ACTIVE",
        detail:
          "Your institution is not active yet. Access is enabled after verification and approval.",
      });
    }

    if (verification.needsRehash) {
      const upgraded = await hashPassword(password);
      await this.pool.query(
        "UPDATE platform_user SET password_hash = $2, updated_at = now() WHERE id = $1",
        [user.id, upgraded],
      );
    }

    if (user.mfa_enabled) {
      if (input.mfaCode) {
        const mfaRes = await this.pool.query<{ secret_encrypted: string }>(
          "SELECT secret_encrypted FROM mfa_enrollment WHERE user_id = $1 AND enabled = TRUE LIMIT 1",
          [user.id],
        );
        const secret = mfaRes.rows[0]
          ? decryptMfaSecret(mfaRes.rows[0].secret_encrypted, this.jwtSecret())
          : "";
        if (!secret || !verifyTotpCode(secret, input.mfaCode)) {
          throw new UnauthorizedException({
            code: "INVALID_MFA_CODE",
            detail: "The 6-digit verification code is invalid or expired.",
          });
        }
      } else {
        const challengeToken = randomBytes(24).toString("hex");
        await this.pool.query(
          `INSERT INTO mfa_challenge (user_id, challenge_token_hash, purpose, expires_at)
           VALUES ($1, $2, 'LOGIN', now() + interval '5 minutes')`,
          [user.id, sha256Hex(challengeToken)],
        );
        return {
          mfaRequired: true,
          challengeToken,
          expiresIn: 300,
          method: "TOTP",
        };
      }
    }

    return this.createSessionAndTokens(
      user,
      isPhone ? "phone" : "email/username",
      Boolean(user.mfa_enabled),
      meta,
    );
  }

  async verifyMfaLogin(
    challengeToken: string,
    code: string,
    meta: { ip?: string; userAgent?: string; correlationId?: string } = {},
  ): Promise<LoginResponse> {
    const hash = sha256Hex(challengeToken.trim());
    const { rows } = await this.pool.query<{
      id: string;
      user_id: string;
      attempts: number;
      expires_at: Date;
      verified_at: Date | null;
    }>(
      `SELECT id, user_id, attempts, expires_at, verified_at
       FROM mfa_challenge
       WHERE challenge_token_hash = $1
       LIMIT 1`,
      [hash],
    );
    const challenge = rows[0];
    if (!challenge || challenge.verified_at || challenge.expires_at.getTime() < Date.now()) {
      throw new UnauthorizedException({
        code: "MFA_CHALLENGE_EXPIRED",
        detail: "MFA challenge has expired. Sign in again.",
      });
    }
    if (challenge.attempts >= 5) {
      throw new ForbiddenException({
        code: "MFA_ATTEMPTS_EXCEEDED",
        detail: "Too many invalid MFA attempts. Start a new login.",
      });
    }

    const mfaRes = await this.pool.query<{ secret_encrypted: string }>(
      "SELECT secret_encrypted FROM mfa_enrollment WHERE user_id = $1 AND enabled = TRUE LIMIT 1",
      [challenge.user_id],
    );
    const secret = mfaRes.rows[0]
      ? decryptMfaSecret(mfaRes.rows[0].secret_encrypted, this.jwtSecret())
      : "";

    if (!secret || !verifyTotpCode(secret, code)) {
      await this.pool.query(
        "UPDATE mfa_challenge SET attempts = attempts + 1 WHERE id = $1",
        [challenge.id],
      );
      throw new UnauthorizedException({
        code: "INVALID_MFA_CODE",
        detail: "Invalid 6-digit authentication code.",
      });
    }

    await this.pool.query(
      "UPDATE mfa_challenge SET verified_at = now() WHERE id = $1",
      [challenge.id],
    );

    const userRes = await this.pool.query<UserRow>(
      `${USER_SELECT} WHERE u.id = $1 LIMIT 1`,
      [challenge.user_id],
    );
    if (!userRes.rows[0]) {
      throw new UnauthorizedException({ code: "UNAUTHENTICATED", detail: "User not found." });
    }

    return this.createSessionAndTokens(userRes.rows[0], "mfa-totp", true, meta);
  }

  private async createSessionAndTokens(
    user: UserRow,
    channel: string,
    mfaVerified: boolean,
    meta: { ip?: string; userAgent?: string; correlationId?: string },
  ): Promise<LoginResponse> {
    const refreshToken = randomBytes(40).toString("hex");
    const refreshHash = sha256Hex(refreshToken);
    const familyId = randomUUID();
    const refreshTtlDays = this.refreshTtlDays();

    const sessionRes = await this.pool.query<{ id: string }>(
      `INSERT INTO user_session
         (user_id, institution_id, refresh_token_hash, family_id, ip_address, user_agent, mfa_verified, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, now() + ($8 || ' days')::interval)
       RETURNING id`,
      [
        user.id,
        user.institution_id,
        refreshHash,
        familyId,
        meta.ip ?? null,
        meta.userAgent?.slice(0, 380) ?? null,
        mfaVerified,
        String(refreshTtlDays),
      ],
    );
    const sessionId = sessionRes.rows[0].id;

    await this.pool.query(
      `UPDATE platform_user
       SET failed_login_count = 0, locked_until = NULL, last_login_at = now(), updated_at = now()
       WHERE id = $1`,
      [user.id],
    );

    await this.audit.record({
      actorEmail: user.email,
      actorUserId: user.id,
      institutionId: user.institution_id,
      tenantId: user.tenant_id,
      action: "USER_SIGNED_IN",
      entityType: "user_session",
      entityId: sessionId,
      detail: `Signed in (${channel})`,
      correlationId: meta.correlationId,
      resultingState: "ACTIVE",
    });

    const permissions = await this.resolvePermissions(user.id, user.role_code);
    const accessTtl = this.accessTtlSeconds();
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role_code,
        permissions,
        institutionId: user.institution_id,
        tenantId: user.tenant_id,
        sessionId,
        tokenType: "USER",
      },
      { expiresIn: accessTtl },
    );

    return {
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresIn: accessTtl,
      user: mapUser(user, permissions),
    };
  }

  async refreshSession(
    rawRefreshToken: string,
    meta: { ip?: string; userAgent?: string; correlationId?: string } = {},
  ): Promise<LoginResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: "REFRESH_REQUIRED",
        detail: "A refresh token is required.",
      });
    }
    const tokenHash = sha256Hex(rawRefreshToken.trim());
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{
        id: string;
        user_id: string;
        institution_id: string | null;
        family_id: string;
        mfa_verified: boolean;
        expires_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT id, user_id, institution_id, family_id, mfa_verified, expires_at, revoked_at
         FROM user_session
         WHERE refresh_token_hash = $1
         LIMIT 1`,
        [tokenHash],
      );
      const existing = rows[0];
      if (!existing) {
        throw new UnauthorizedException({
          code: "INVALID_REFRESH_TOKEN",
          detail: "Session is invalid or has expired.",
        });
      }

      if (existing.revoked_at) {
        await client.query(
          "UPDATE user_session SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL",
          [existing.family_id],
        );
        await this.audit.record(
          {
            actorUserId: existing.user_id,
            institutionId: existing.institution_id,
            action: "REFRESH_TOKEN_REUSE_DETECTED",
            entityType: "user_session",
            entityId: existing.id,
            detail: "Revoked token reused; entire session family invalidated",
            correlationId: meta.correlationId,
            authorizationOutcome: "DENIED",
          },
          client,
        );
        await client.query("COMMIT");
        throw new UnauthorizedException({
          code: "SESSION_REVOKED",
          detail: "Session was revoked for security. Please sign in again.",
        });
      }

      if (existing.expires_at.getTime() < Date.now()) {
        await client.query(
          "UPDATE user_session SET revoked_at = now() WHERE id = $1",
          [existing.id],
        );
        await client.query("COMMIT");
        throw new UnauthorizedException({
          code: "SESSION_EXPIRED",
          detail: "Refresh token expired. Please sign in again.",
        });
      }

      const userRes = await client.query<UserRow>(
        `${USER_SELECT} WHERE u.id = $1 LIMIT 1`,
        [existing.user_id],
      );
      const user = userRes.rows[0];
      if (!user || user.status !== "ACTIVE" || (user.institution_status && user.institution_status !== "ACTIVE")) {
        await client.query(
          "UPDATE user_session SET revoked_at = now() WHERE id = $1",
          [existing.id],
        );
        await client.query("COMMIT");
        throw new ForbiddenException({
          code: "ACCOUNT_NOT_ACTIVE",
          detail: "Account or institution is no longer active.",
        });
      }

      const nextRefresh = randomBytes(40).toString("hex");
      const nextSessionRes = await client.query<{ id: string }>(
        `INSERT INTO user_session
           (user_id, institution_id, refresh_token_hash, family_id, ip_address, user_agent, mfa_verified, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now() + ($8 || ' days')::interval)
         RETURNING id`,
        [
          user.id,
          user.institution_id,
          sha256Hex(nextRefresh),
          existing.family_id,
          meta.ip ?? null,
          meta.userAgent?.slice(0, 380) ?? null,
          existing.mfa_verified,
          String(this.refreshTtlDays()),
        ],
      );
      const nextSessionId = nextSessionRes.rows[0].id;

      await client.query(
        "UPDATE user_session SET revoked_at = now(), replaced_by_session_id = $2 WHERE id = $1",
        [existing.id, nextSessionId],
      );

      await client.query("COMMIT");

      const permissions = await this.resolvePermissions(user.id, user.role_code);
      const accessTtl = this.accessTtlSeconds();
      const accessToken = await this.jwt.signAsync(
        {
          sub: user.id,
          email: user.email,
          role: user.role_code,
          permissions,
          institutionId: user.institution_id,
          tenantId: user.tenant_id,
          sessionId: nextSessionId,
          tokenType: "USER",
        },
        { expiresIn: accessTtl },
      );

      return {
        accessToken,
        refreshToken: nextRefresh,
        tokenType: "Bearer",
        expiresIn: accessTtl,
        user: mapUser(user, permissions),
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async logout(rawRefreshToken: string | null, userId?: string, sessionId?: string | null) {
    if (rawRefreshToken) {
      await this.pool.query(
        "UPDATE user_session SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL",
        [sha256Hex(rawRefreshToken)],
      );
    } else if (sessionId) {
      await this.pool.query(
        "UPDATE user_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
        [sessionId],
      );
    }
    if (userId) {
      await this.audit.record({
        actorUserId: userId,
        action: "USER_SIGNED_OUT",
        entityType: "user_session",
        entityId: sessionId ?? null,
        detail: "User logged out and session revoked",
      });
    }
    return { acknowledged: true };
  }

  async logoutAll(userId: string) {
    await this.pool.query(
      "UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId],
    );
    await this.audit.record({
      actorUserId: userId,
      action: "ALL_SESSIONS_REVOKED",
      entityType: "platform_user",
      entityId: userId,
      detail: "All active sessions revoked by user",
    });
    return { acknowledged: true };
  }

  async listSessions(userId: string, currentSessionId?: string | null) {
    const { rows } = await this.pool.query<{
      id: string;
      ip_address: string | null;
      user_agent: string | null;
      mfa_verified: boolean;
      expires_at: Date;
      revoked_at: Date | null;
      last_used_at: Date;
      created_at: Date;
    }>(
      `SELECT id, ip_address, user_agent, mfa_verified, expires_at, revoked_at, last_used_at, created_at
       FROM user_session
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 25`,
      [userId],
    );
    return {
      content: rows.map((row) => ({
        id: row.id,
        current: row.id === currentSessionId,
        ipAddress: row.ip_address || "Internal",
        userAgent: row.user_agent || "Browser session",
        mfaVerified: row.mfa_verified,
        active: !row.revoked_at && row.expires_at.getTime() > Date.now(),
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        lastUsedAt: row.last_used_at,
        createdAt: row.created_at,
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    const { rowCount } = await this.pool.query(
      `UPDATE user_session
       SET revoked_at = now()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [sessionId, userId],
    );
    if (!rowCount) {
      throw new BadRequestException({
        code: "SESSION_NOT_FOUND",
        detail: "Active session not found for this user.",
      });
    }
    return { acknowledged: true, sessionId };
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
    const permissions = await this.resolvePermissions(rows[0].id, rows[0].role_code);
    return mapUser(rows[0], permissions);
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
    await this.audit.record({
      actorUserId: userId,
      action: "PROFILE_UPDATED",
      entityType: "platform_user",
      entityId: userId,
      detail: "User updated profile metadata",
    });
    return this.me(userId);
  }

  async uploadAvatar(
    userId: string,
    institutionId: string | null,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
  ): Promise<UserView> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException({
        code: "FILE_REQUIRED",
        detail: "Attach an image file (PNG, JPEG, or WebP).",
      });
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException({
        code: "FILE_TOO_LARGE",
        detail: "Profile picture must be 5 MB or smaller.",
      });
    }
    const isPng =
      file.buffer.length >= 4 &&
      file.buffer[0] === 0x89 &&
      file.buffer[1] === 0x50 &&
      file.buffer[2] === 0x4e &&
      file.buffer[3] === 0x47;
    const isJpeg =
      file.buffer.length >= 3 &&
      file.buffer[0] === 0xff &&
      file.buffer[1] === 0xd8 &&
      file.buffer[2] === 0xff;
    const isWebp =
      file.buffer.length >= 12 &&
      file.buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      file.buffer.subarray(8, 12).toString("ascii") === "WEBP";
    if (!isPng && !isJpeg && !isWebp) {
      throw new BadRequestException({
        code: "UNSUPPORTED_MEDIA_TYPE",
        detail: "Profile picture must be a valid PNG, JPEG, or WebP image.",
      });
    }
    const resolvedMime = isPng ? "image/png" : isJpeg ? "image/jpeg" : "image/webp";
    const dir = resolve(
      process.cwd(),
      this.config.get<string>("UPLOAD_DIR") ?? "storage/documents",
    );
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const safeName =
      file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "avatar.png";
    const storageKey = `avatar_${userId}_${randomUUID()}_${safeName}`;
    writeFileSync(join(dir, storageKey), file.buffer, { mode: 0o600 });
    const sha256Hash = createHash("sha256").update(file.buffer).digest("hex");

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const docRes = await client.query<{ id: string }>(
        `INSERT INTO document
           (owner_institution_id, entity_type, entity_id, category, original_filename, storage_key,
            mime_type, size_bytes, sha256_hash, version_no, uploaded_by_user_id, classification, scan_status)
         VALUES ($1, 'USER_AVATAR', $2, 'Profile Picture', $3, $4, $5, $6, $7, 1, $2, 'INTERNAL', 'VERIFIED')
         RETURNING id`,
        [
          institutionId,
          userId,
          file.originalname.slice(0, 200),
          storageKey,
          resolvedMime,
          file.size,
          sha256Hash,
        ],
      );
      await client.query(
        "UPDATE platform_user SET avatar_document_id = $2, updated_at = now() WHERE id = $1",
        [userId, docRes.rows[0].id],
      );
      await this.audit.record(
        {
          actorUserId: userId,
          institutionId,
          action: "PROFILE_AVATAR_UPDATED",
          entityType: "platform_user",
          entityId: userId,
          detail: `Updated profile picture (${resolvedMime}, ${file.size} bytes)`,
        },
        client,
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.me(userId);
  }

  async removeAvatar(userId: string): Promise<UserView> {
    await this.pool.query(
      "UPDATE platform_user SET avatar_document_id = NULL, updated_at = now() WHERE id = $1",
      [userId],
    );
    await this.audit.record({
      actorUserId: userId,
      action: "PROFILE_AVATAR_REMOVED",
      entityType: "platform_user",
      entityId: userId,
      detail: "Removed profile picture",
    });
    return this.me(userId);
  }

  async getAvatarBinary(userId: string): Promise<{ mimeType: string; buffer: Buffer } | null> {
    const { rows } = await this.pool.query<{
      storage_key: string;
      mime_type: string;
    }>(
      `SELECT d.storage_key, d.mime_type
       FROM platform_user u
       JOIN document d ON d.id = u.avatar_document_id
       WHERE u.id = $1
       LIMIT 1`,
      [userId],
    );
    const doc = rows[0];
    if (!doc) return null;
    const dir = resolve(
      process.cwd(),
      this.config.get<string>("UPLOAD_DIR") ?? "storage/documents",
    );
    const filePath = join(dir, doc.storage_key);
    if (!existsSync(filePath)) return null;
    return { mimeType: doc.mime_type, buffer: readFileSync(filePath) };
  }

  async forgotPassword(identifier: string, correlationId?: string) {
    const trimmed = identifier.trim();
    const isPhone = /^\+?\d[\d\s-]{6,}$/.test(trimmed);
    const { rows } = !isPhone
      ? await this.pool.query<{ id: string; email: string; institution_id: string | null }>(
          `SELECT id, email, institution_id FROM platform_user
           WHERE lower(email) = $1
              OR split_part(lower(email), '@', 1) = $1
           LIMIT 1`,
          [trimmed.toLowerCase()],
        )
      : await this.pool.query<{ id: string; email: string; institution_id: string | null }>(
          `SELECT id, email, institution_id FROM platform_user
           WHERE phone IS NOT NULL
             AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 9) = $1
           LIMIT 1`,
          [normalizePhoneDigits(trimmed)],
        );

    let deliveryMode: "SMTP" | "NOT_CONFIGURED" = this.mailer.isSmtpConfigured()
      ? "SMTP"
      : "NOT_CONFIGURED";

    if (rows[0]) {
      const user = rows[0];
      const rawToken = randomBytes(24).toString("hex");
      const appBase = this.config.get<string>("APP_BASE_URL") ?? "http://localhost:3000";
      const dispatch = await this.mailer.sendTransactionalEmail({
        to: user.email,
        subject: "NGELP — Password reset request",
        textBody: `Reset your password at: ${appBase}/forgot-password?token=${rawToken}\nThis token expires in 30 minutes.`,
        correlationId,
      });
      deliveryMode = dispatch.mode;

      await this.pool.query(
        `INSERT INTO password_reset_token
           (user_id, token_hash, delivery_channel, delivery_destination, delivery_status, expires_at)
         VALUES ($1,$2,'EMAIL',$3,$4, now() + interval '30 minutes')`,
        [
          user.id,
          sha256Hex(rawToken),
          user.email,
          dispatch.delivered ? "DELIVERED_SMTP" : "NOT_CONFIGURED",
        ],
      );

      await this.notifications.emit({
        userId: user.id,
        institutionId: user.institution_id,
        category: "security",
        title: "Password reset requested",
        message: "A password reset token was generated for your account.",
        href: "/applicant/security",
      });

      await this.audit.record({
        actorEmail: user.email,
        actorUserId: user.id,
        institutionId: user.institution_id,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "platform_user",
        entityId: user.id,
        detail: `Credential recovery requested (${dispatch.mode})`,
        correlationId,
      });
    }

    return {
      acknowledged: true,
      deliveryMode,
      message:
        deliveryMode === "SMTP"
          ? "If a matching active account exists, password reset instructions have been sent via email."
          : "If a matching active account exists, a password reset token has been generated. External SMTP delivery is currently NOT_CONFIGURED; contact your institution administrator to complete reset.",
    };
  }

  async resetPassword(token: string, newPassword: string, correlationId?: string) {
    const tokenHash = sha256Hex(token.trim());
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{
        id: string;
        user_id: string;
        expires_at: Date;
        used_at: Date | null;
      }>(
        `SELECT id, user_id, expires_at, used_at
         FROM password_reset_token
         WHERE token_hash = $1
         LIMIT 1`,
        [tokenHash],
      );
      const record = rows[0];
      if (!record || record.used_at || record.expires_at.getTime() < Date.now()) {
        throw new BadRequestException({
          code: "INVALID_RESET_TOKEN",
          detail: "The password reset token is invalid or has expired.",
        });
      }

      const newHash = await hashPassword(newPassword);
      await client.query(
        `UPDATE platform_user
         SET password_hash = $2, failed_login_count = 0, locked_until = NULL,
             password_changed_at = now(), updated_at = now()
         WHERE id = $1`,
        [record.user_id, newHash],
      );
      await client.query(
        "UPDATE password_reset_token SET used_at = now() WHERE id = $1",
        [record.id],
      );
      await client.query(
        "UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
        [record.user_id],
      );

      await this.audit.record(
        {
          actorUserId: record.user_id,
          action: "PASSWORD_RESET_COMPLETED",
          entityType: "platform_user",
          entityId: record.user_id,
          detail: "Password reset completed and active sessions revoked",
          correlationId,
        },
        client,
      );

      await client.query("COMMIT");
      return { acknowledged: true, message: "Password updated. Sign in with your new password." };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async changePassword(userId: string, body: ChangePasswordDto) {
    const { rows } = await this.pool.query<{ password_hash: string; email: string }>(
      "SELECT password_hash, email FROM platform_user WHERE id = $1 LIMIT 1",
      [userId],
    );
    if (!rows[0]) {
      throw new UnauthorizedException({ code: "UNAUTHENTICATED", detail: "User not found." });
    }
    const check = await verifyPassword(body.currentPassword, rows[0].password_hash);
    if (!check.valid) {
      throw new UnauthorizedException({
        code: "INVALID_PASSWORD",
        detail: "Current password is incorrect.",
      });
    }
    const nextHash = await hashPassword(body.newPassword);
    await this.pool.query(
      `UPDATE platform_user
       SET password_hash = $2, password_changed_at = now(), updated_at = now()
       WHERE id = $1`,
      [userId, nextHash],
    );
    await this.audit.record({
      actorEmail: rows[0].email,
      actorUserId: userId,
      action: "PASSWORD_CHANGED",
      entityType: "platform_user",
      entityId: userId,
      detail: "User rotated account password",
    });
    return { acknowledged: true };
  }

  async verifyEmail(token: string) {
    const { rows } = await this.pool.query<{
      id: string;
      user_id: string;
      expires_at: Date;
      verified_at: Date | null;
    }>(
      "SELECT id, user_id, expires_at, verified_at FROM verification_token WHERE token_hash = $1 LIMIT 1",
      [sha256Hex(token.trim())],
    );
    const record = rows[0];
    if (!record || record.verified_at || record.expires_at.getTime() < Date.now()) {
      throw new BadRequestException({
        code: "INVALID_VERIFICATION_TOKEN",
        detail: "Verification token is invalid or expired.",
      });
    }
    await this.pool.query("UPDATE verification_token SET verified_at = now() WHERE id = $1", [
      record.id,
    ]);
    await this.pool.query(
      "UPDATE platform_user SET email_verified = TRUE, updated_at = now() WHERE id = $1",
      [record.user_id],
    );
    await this.audit.record({
      actorUserId: record.user_id,
      action: "EMAIL_VERIFIED",
      entityType: "platform_user",
      entityId: record.user_id,
      detail: "Email address verified via token",
    });
    return { acknowledged: true, emailVerified: true };
  }

  async acceptInvitation(input: AcceptInvitationDto, correlationId?: string) {
    const tokenHash = sha256Hex(input.token.trim());
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const invRes = await client.query<{
        id: string;
        institution_id: string;
        email: string;
        full_name: string;
        job_title: string | null;
        phone: string | null;
        role_code: string;
        branch_id: string | null;
        status: string;
        expires_at: Date;
        invited_by_user_id: string | null;
      }>(
        `SELECT * FROM user_invitation WHERE token_hash = $1 FOR UPDATE`,
        [tokenHash],
      );
      const inv = invRes.rows[0];
      if (!inv) {
        throw new BadRequestException({
          code: "INVALID_INVITATION_TOKEN",
          detail: "Invitation token is invalid.",
        });
      }
      if (inv.status !== "INVITED") {
        throw new BadRequestException({
          code: "INVITATION_ALREADY_USED",
          detail: `Invitation is no longer valid (status: ${inv.status}).`,
        });
      }
      if (inv.expires_at.getTime() < Date.now()) {
        await client.query(
          "UPDATE user_invitation SET status = 'EXPIRED', updated_at = now() WHERE id = $1",
          [inv.id],
        );
        await client.query("COMMIT");
        throw new BadRequestException({
          code: "INVITATION_EXPIRED",
          detail: "This invitation token has expired. Request a new invitation from your administrator.",
        });
      }

      const instRes = await client.query<{
        id: string;
        tenant_id: string | null;
        legal_name: string;
        status: string;
      }>("SELECT id, tenant_id, legal_name, status FROM institution WHERE id = $1 LIMIT 1", [
        inv.institution_id,
      ]);
      const inst = instRes.rows[0];
      if (!inst || !["ACTIVE", "APPROVED"].includes(inst.status)) {
        throw new ForbiddenException({
          code: "INSTITUTION_NOT_ACTIVE",
          detail: "The inviting institution is not active.",
        });
      }

      const passwordHash = await hashPassword(input.password);
      const fullName = input.fullName?.trim() || inv.full_name;
      const phone = input.phone?.trim() || inv.phone;

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO platform_user
           (email, password_hash, full_name, job_title, phone, status, role_code, institution_id, email_verified, password_changed_at)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,TRUE,now())
         ON CONFLICT (email) DO UPDATE SET
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           phone = COALESCE(EXCLUDED.phone, platform_user.phone),
           status = 'ACTIVE',
           role_code = EXCLUDED.role_code,
           institution_id = EXCLUDED.institution_id,
           email_verified = TRUE,
           password_changed_at = now(),
           updated_at = now()
         RETURNING id`,
        [
          inv.email.toLowerCase(),
          passwordHash,
          fullName,
          inv.job_title,
          phone,
          inv.role_code,
          inv.institution_id,
        ],
      );
      const userId = userRes.rows[0].id;

      const roleRes = await client.query<{ id: string }>(
        "SELECT id FROM role WHERE code = $1 LIMIT 1",
        [inv.role_code],
      );
      if (roleRes.rows[0]) {
        await client.query(
          `INSERT INTO institutional_membership
             (user_id, institution_id, tenant_id, role_id, status, is_primary, delegated_by)
           VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,$5)
           ON CONFLICT (user_id, institution_id, role_id) DO UPDATE SET status = 'ACTIVE', updated_at = now()`,
          [userId, inv.institution_id, inst.tenant_id, roleRes.rows[0].id, inv.invited_by_user_id],
        );
      }

      if (inv.branch_id) {
        await client.query(
          `INSERT INTO branch_membership
             (user_id, branch_id, institution_id, branch_role, is_primary, status, assigned_by)
           VALUES ($1,$2,$3,'BRANCH_MEMBER',TRUE,'ACTIVE',$4)
           ON CONFLICT (user_id, branch_id) DO UPDATE SET status = 'ACTIVE', updated_at = now()`,
          [userId, inv.branch_id, inv.institution_id, inv.invited_by_user_id],
        );
      }

      await client.query(
        `UPDATE user_invitation
         SET status = 'ACTIVE', accepted_by_user_id = $2, accepted_at = now(), updated_at = now()
         WHERE id = $1`,
        [inv.id, userId],
      );

      await this.audit.record(
        {
          actorEmail: inv.email.toLowerCase(),
          actorUserId: userId,
          institutionId: inv.institution_id,
          tenantId: inst.tenant_id,
          action: "USER_INVITATION_ACCEPTED",
          entityType: "user_invitation",
          entityId: inv.id,
          detail: `${inv.email} accepted invitation and activated role ${inv.role_code} in ${inst.legal_name}`,
          correlationId,
          previousState: "INVITED",
          resultingState: "ACTIVE",
        },
        client,
      );

      await client.query("COMMIT");
      return {
        acknowledged: true,
        email: inv.email.toLowerCase(),
        roleCode: inv.role_code,
        institutionId: inv.institution_id,
        institutionName: inst.legal_name,
        message: "Account activated. You can now sign in with your email and password.",
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async setupMfa(userId: string, email: string) {
    const secret = generateTotpSecret();
    const encrypted = encryptMfaSecret(secret, this.jwtSecret());
    await this.pool.query(
      `INSERT INTO mfa_enrollment (user_id, method, secret_encrypted, enabled)
       VALUES ($1, 'TOTP', $2, FALSE)
       ON CONFLICT (user_id) DO UPDATE SET
         secret_encrypted = EXCLUDED.secret_encrypted,
         enabled = FALSE,
         updated_at = now()`,
      [userId, encrypted],
    );
    return {
      method: "TOTP",
      secret,
      otpauthUri: buildTotpUri(secret, email),
    };
  }

  async enableMfa(userId: string, code: string) {
    const { rows } = await this.pool.query<{ secret_encrypted: string }>(
      "SELECT secret_encrypted FROM mfa_enrollment WHERE user_id = $1 LIMIT 1",
      [userId],
    );
    if (!rows[0]) {
      throw new BadRequestException({
        code: "MFA_NOT_INITIALIZED",
        detail: "Start MFA setup first.",
      });
    }
    const secret = decryptMfaSecret(rows[0].secret_encrypted, this.jwtSecret());
    if (!verifyTotpCode(secret, code)) {
      throw new BadRequestException({
        code: "INVALID_MFA_CODE",
        detail: "The 6-digit authenticator code does not match.",
      });
    }
    await this.pool.query(
      "UPDATE mfa_enrollment SET enabled = TRUE, verified_at = now(), updated_at = now() WHERE user_id = $1",
      [userId],
    );
    await this.pool.query(
      "UPDATE platform_user SET mfa_required = TRUE, updated_at = now() WHERE id = $1",
      [userId],
    );
    await this.audit.record({
      actorUserId: userId,
      action: "MFA_ENABLED",
      entityType: "platform_user",
      entityId: userId,
      detail: "TOTP multi-factor authentication enabled",
    });
    return { acknowledged: true, mfaEnabled: true };
  }

  async disableMfa(userId: string, code: string) {
    const { rows } = await this.pool.query<{ secret_encrypted: string }>(
      "SELECT secret_encrypted FROM mfa_enrollment WHERE user_id = $1 AND enabled = TRUE LIMIT 1",
      [userId],
    );
    if (!rows[0]) {
      return { acknowledged: true, mfaEnabled: false };
    }
    const secret = decryptMfaSecret(rows[0].secret_encrypted, this.jwtSecret());
    if (!verifyTotpCode(secret, code)) {
      throw new BadRequestException({
        code: "INVALID_MFA_CODE",
        detail: "Provide a valid 6-digit code to disable MFA.",
      });
    }
    await this.pool.query(
      "UPDATE mfa_enrollment SET enabled = FALSE, updated_at = now() WHERE user_id = $1",
      [userId],
    );
    await this.pool.query(
      "UPDATE platform_user SET mfa_required = FALSE, updated_at = now() WHERE id = $1",
      [userId],
    );
    await this.audit.record({
      actorUserId: userId,
      action: "MFA_DISABLED",
      entityType: "platform_user",
      entityId: userId,
      detail: "TOTP multi-factor authentication disabled",
    });
    return { acknowledged: true, mfaEnabled: false };
  }

  async issueServiceToken(input: ServiceTokenDto) {
    const { rows } = await this.pool.query<{
      id: string;
      institution_id: string;
      client_id: string;
      client_secret_hash: string;
      scopes: string[];
      status: string;
    }>(
      `SELECT id, institution_id, client_id, client_secret_hash, scopes, status
       FROM service_api_client
       WHERE client_id = $1
       LIMIT 1`,
      [input.clientId.trim()],
    );
    const clientRow = rows[0];
    if (!clientRow || clientRow.status !== "ACTIVE") {
      throw new UnauthorizedException({
        code: "INVALID_CLIENT",
        detail: "Service client credentials are invalid or inactive.",
      });
    }
    const verified = await verifyPassword(input.clientSecret, clientRow.client_secret_hash);
    if (!verified.valid) {
      throw new UnauthorizedException({
        code: "INVALID_CLIENT",
        detail: "Service client credentials are invalid.",
      });
    }
    await this.pool.query(
      "UPDATE service_api_client SET last_used_at = now(), updated_at = now() WHERE id = $1",
      [clientRow.id],
    );
    const ttl = 1800;
    const accessToken = await this.jwt.signAsync(
      {
        sub: clientRow.id,
        email: `${clientRow.client_id}@service.ngelp.local`,
        role: "INTEGRATION_SERVICE",
        permissions: clientRow.scopes,
        institutionId: clientRow.institution_id,
        tokenType: "SERVICE",
      },
      { expiresIn: ttl },
    );
    return { accessToken, tokenType: "Bearer", expiresIn: ttl, scopes: clientRow.scopes };
  }

  private async resolvePermissions(userId: string, primaryRoleCode: string): Promise<string[]> {
    const dbPerms = await this.pool.query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM institutional_membership m
       JOIN role_permission rp ON rp.role_id = m.role_id
       JOIN permission p ON p.id = rp.permission_id
       WHERE m.user_id = $1 AND m.status = 'ACTIVE'`,
      [userId],
    );
    const set = new Set<string>(permissionsForRole(primaryRoleCode));
    for (const row of dbPerms.rows) {
      set.add(row.code);
    }
    return Array.from(set);
  }
}

function mapUser(row: UserRow, permissions: string[]): UserView {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    jobTitle: row.job_title,
    phone: row.phone,
    status: row.status,
    roleCode: row.role_code,
    roles: [row.role_code],
    permissions,
    institutionId: row.institution_id,
    tenantId: row.tenant_id,
    institutionName: row.institution_name,
    institutionShortName: row.institution_short_name,
    institutionCode: row.institution_code,
    institutionType: row.institution_type,
    institutionStatus: row.institution_status,
    institutionRegistrationNumber: row.institution_registration_number,
    institutionLogoUrl: row.institution_logo_url,
    branchId: row.branch_id,
    branchName: row.branch_name,
    emailVerified: Boolean(row.email_verified),
    mfaEnabled: Boolean(row.mfa_enabled),
    avatarUrl: row.avatar_document_id
      ? `/api/v1/auth/avatar/${row.id}?v=${row.avatar_document_id.slice(0, 8)}`
      : null,
  };
}
