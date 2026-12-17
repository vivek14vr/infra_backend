import { createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";

import { RedisCacheService } from "../common/cache/redis-cache.service";
import { Employee } from "../employees/employee.schema";
import { AuthUser } from "./auth-user.schema";
import { hashPassword, verifyPassword } from "./password";
import { RefreshSession } from "./refresh-session.schema";
import { AuthRole, AuthenticatedUser } from "./auth.types";

type AuthUserRecord = AuthUser & { _id: Types.ObjectId };
type RefreshSessionRecord = RefreshSession & { _id: Types.ObjectId };
type JwtPayload = { sub: string; email: string; name: string; role: AuthRole; employeeId: string | null; iss: string; aud: string; iat: number; exp: number };
type LoginFailureRecord = { count: number; resetAt: number };

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlMs: number;
  private readonly issuer: string;
  private readonly audience: string;
  private readonly cookieName: string;
  private readonly cookiePath = "/api/auth";
  private readonly cookieSecure: boolean;
  private readonly cookieSameSite: "lax" | "strict" | "none";
  private readonly loginFailureWindowSeconds = 60;
  private readonly loginFailureLimit = 10;
  private readonly localLoginFailures = new Map<string, LoginFailureRecord>();

  constructor(
    @InjectModel(AuthUser.name) private readonly authUserModel: Model<AuthUser>,
    @InjectModel(RefreshSession.name) private readonly refreshSessionModel: Model<RefreshSession>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<Employee>,
    private readonly config: ConfigService,
    private readonly redis: RedisCacheService,
  ) {
    const secret = config.get<string>("JWT_ACCESS_SECRET")?.trim();
    if (!secret || Buffer.byteLength(secret) < 32) throw new Error("JWT_ACCESS_SECRET must be configured with at least 32 bytes.");
    this.accessSecret = secret;
    this.accessTtlSeconds = this.readPositiveNumber("JWT_ACCESS_TTL_SECONDS", 900);
    this.refreshTtlMs = this.readPositiveNumber("REFRESH_TOKEN_TTL_DAYS", 30) * 24 * 60 * 60 * 1000;
    this.issuer = config.get<string>("JWT_ISSUER", "chainpuria-infra");
    this.audience = config.get<string>("JWT_AUDIENCE", "chainpuria-admin");
    this.cookieName = config.get<string>("AUTH_REFRESH_COOKIE", "chainpuria.refresh");
    this.cookieSecure = config.get<string>("AUTH_COOKIE_SECURE", config.get<string>("NODE_ENV", "development") === "production" ? "true" : "false") === "true";
    this.cookieSameSite = this.readSameSite(config.get<string>("AUTH_COOKIE_SAMESITE", "lax"));
    if (this.cookieSameSite === "none" && !this.cookieSecure) throw new Error("AUTH_COOKIE_SAMESITE=none requires AUTH_COOKIE_SECURE=true.");
  }

  async login(email: string, password: string, source = "unknown") {
    const normalisedEmail = email.trim().toLowerCase();
    const rateKey = this.loginRateKey(normalisedEmail, source);
    if (await this.loginFailureCount(rateKey) >= this.loginFailureLimit) {
      throw new HttpException("Too many sign-in attempts. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
    }

    const user = await this.authUserModel.findOne({ email: normalisedEmail, active: true }).lean<AuthUserRecord>();
    if (!user || !verifyPassword(password, user.passwordHash)) {
      const failures = await this.recordLoginFailure(rateKey);
      if (failures >= this.loginFailureLimit) throw new HttpException("Too many sign-in attempts. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
      throw new UnauthorizedException("Invalid email or password.");
    }

    await this.clearLoginFailures(rateKey);
    return this.issueSession(user);
  }

  async refresh(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const session = await this.refreshSessionModel.findOne({ tokenHash }).lean<RefreshSessionRecord>();
    if (!session) throw new UnauthorizedException("Refresh session is invalid.");
    if (session.revokedAt || session.replacedByHash) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException("Refresh token reuse detected. Sign in again.");
    }
    const expiresAt = new Date(session.expiresAt).getTime();
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      await this.refreshSessionModel.updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } });
      throw new UnauthorizedException("Refresh session has expired. Sign in again.");
    }

    const user = await this.authUserModel.findOne({ _id: session.userId, active: true }).lean<AuthUserRecord>();
    if (!user) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException("This account is no longer active.");
    }

    const nextRawToken = this.createRefreshToken();
    const nextHash = this.hashToken(nextRawToken);
    try {
      await this.refreshSessionModel.create({ userId: user._id, familyId: session.familyId, tokenHash: nextHash, expiresAt: new Date(expiresAt) });
    } catch (error) {
      await this.revokeFamily(session.familyId);
      throw error;
    }

    let rotation: { matchedCount: number };
    try {
      rotation = await this.refreshSessionModel.updateOne(
        { _id: session._id, revokedAt: null },
        { $set: { revokedAt: new Date(), replacedByHash: nextHash } },
      );
    } catch (error) {
      await this.revokeFamily(session.familyId);
      throw error;
    }
    if (rotation.matchedCount !== 1) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException("Refresh token reuse detected. Sign in again.");
    }
    return { ...this.publicSession(user), refreshToken: nextRawToken };
  }

  async logout(rawToken?: string): Promise<void> {
    if (!rawToken) return;
    await this.refreshSessionModel.updateOne({ tokenHash: this.hashToken(rawToken), revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  verifyAccessToken(token: string): AuthenticatedUser {
    const parts = token.split(".");
    if (parts.length !== 3) throw new UnauthorizedException("A valid access token is required.");
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    let header: { alg?: string; typ?: string };
    let payload: JwtPayload;
    try {
      header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as { alg?: string; typ?: string };
      payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as JwtPayload;
    } catch {
      throw new UnauthorizedException("A valid access token is required.");
    }

    const expectedSignature = createHmac("sha256", this.accessSecret).update(`${encodedHeader}.${encodedPayload}`).digest();
    const receivedSignature = Buffer.from(encodedSignature, "base64url");
    if (header.alg !== "HS256" || header.typ !== "JWT" || receivedSignature.length !== expectedSignature.length || !timingSafeEqual(receivedSignature, expectedSignature)) {
      throw new UnauthorizedException("A valid access token is required.");
    }
    if (
      payload.iss !== this.issuer ||
      payload.aud !== this.audience ||
      !Types.ObjectId.isValid(payload.sub) ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new UnauthorizedException("Access token is expired or invalid.");
    }
    if (payload.role !== "admin" && payload.role !== "employee") throw new UnauthorizedException("Access token is invalid.");
    const employeeId = payload.employeeId ?? null;
    if (employeeId !== null && (!Types.ObjectId.isValid(employeeId) || typeof employeeId !== "string")) {
      throw new UnauthorizedException("Access token is invalid.");
    }
    return { id: payload.sub, email: payload.email, name: payload.name, role: payload.role, employeeId };
  }

  async getActiveUser(userId: string): Promise<AuthenticatedUser> {
    if (!Types.ObjectId.isValid(userId)) throw new UnauthorizedException("A valid access token is required.");
    const user = await this.authUserModel.findOne({ _id: new Types.ObjectId(userId), active: true }).lean<AuthUserRecord>();
    if (!user) throw new UnauthorizedException("This account is no longer active.");

    if (user.role === "employee") {
      if (!user.employeeId) throw new UnauthorizedException("This employee account is not linked to an active employee.");
      const employee = await this.employeeModel.findOne({ _id: user.employeeId, status: "active" }).select("_id").lean();
      if (!employee) throw new UnauthorizedException("This employee account is no longer active.");
    }

    return this.toPublicUser(user);
  }

  async provisionEmployeeAccount(employeeId: string, password: string) {
    if (!Types.ObjectId.isValid(employeeId)) throw new BadRequestException("Invalid employee id.");
    const employee = await this.employeeModel.findById(employeeId).lean<Employee & { _id: Types.ObjectId }>();
    if (!employee) throw new NotFoundException("Employee not found");
    await this.syncEmployeeAccount(employee, password);
    return { message: "Employee login enabled." };
  }

  async assertEmployeeAccountAvailable(employee: (Employee & { _id: Types.ObjectId }) | null, password?: string): Promise<void> {
    if (!employee) return;
    const accountByEmployee = await this.authUserModel.findOne({ employeeId: employee._id }).lean<AuthUserRecord>();
    if (!employee.email) {
      if (password) throw new BadRequestException("An employee email is required before enabling login.");
      return;
    }

    const accountByEmail = await this.authUserModel.findOne({ email: employee.email.toLowerCase() }).lean<AuthUserRecord>();
    if (accountByEmail && (!accountByEmployee || accountByEmail._id.toString() !== accountByEmployee._id.toString())) {
      if (!(await this.canReuseDetachedAccount(accountByEmail, employee._id))) {
        throw new ConflictException("A login account already uses this email.");
      }
      const emailAccountBelongsToEmployee = accountByEmail.employeeId?.toString() === employee._id.toString();
      if (accountByEmployee && !emailAccountBelongsToEmployee || !password && !emailAccountBelongsToEmployee) {
        throw new ConflictException("This email belongs to a previous login account. Set a new password to reclaim it.");
      }
    }
  }

  async syncEmployeeAccount(employee: (Employee & { _id: Types.ObjectId }) | null, password?: string): Promise<void> {
    if (!employee) return;
    const accountByEmployee = await this.authUserModel.findOne({ employeeId: employee._id }).lean<AuthUserRecord>();
    if (!employee.email) {
      if (password) throw new BadRequestException("An employee email is required before enabling login.");
      if (accountByEmployee) {
        await this.revokeUserSessions(accountByEmployee._id);
        await this.authUserModel.updateOne({ _id: accountByEmployee._id }, { $set: { active: false } });
      }
      return;
    }

    const accountByEmail = await this.authUserModel.findOne({ email: employee.email.toLowerCase() }).lean<AuthUserRecord>();
    let account = accountByEmployee;
    let reassigningAccount = false;
    if (accountByEmail && (!account || accountByEmail._id.toString() !== account._id.toString())) {
      if (!(await this.canReuseDetachedAccount(accountByEmail, employee._id))) {
        throw new ConflictException("A login account already uses this email.");
      }
      const emailAccountBelongsToEmployee = accountByEmail.employeeId?.toString() === employee._id.toString();
      if (!password && !emailAccountBelongsToEmployee) {
        if (!account) return;
        throw new ConflictException("Set a new password before reclaiming this login email.");
      }
      account = accountByEmail;
      reassigningAccount = !emailAccountBelongsToEmployee;
    }
    if (!password && !account) return;

    const updates: Partial<AuthUser> = { email: employee.email.toLowerCase(), name: employee.name, role: "employee", employeeId: employee._id, active: employee.status === "active" };
    if (password) updates.passwordHash = hashPassword(password);
    try {
      if (account) {
        const shouldRevokeSessions = employee.status !== "active" || Boolean(password) || reassigningAccount;
        if (shouldRevokeSessions) await this.revokeUserSessions(account._id);
        await this.authUserModel.updateOne({ _id: account._id }, { $set: updates });
        if (accountByEmployee && accountByEmployee._id.toString() !== account._id.toString()) {
          await this.revokeUserSessions(accountByEmployee._id);
          await this.authUserModel.updateOne({ _id: accountByEmployee._id }, { $set: { active: false }, $unset: { employeeId: 1 } });
        }
      } else {
        await this.authUserModel.create({ ...updates, passwordHash: hashPassword(password as string) });
      }
    } catch (error) {
      if (this.isDuplicateKey(error)) throw new ConflictException("A login account already uses this email.");
      throw error;
    }
  }

  async disableEmployeeAccount(employeeId: string): Promise<void> {
    if (!Types.ObjectId.isValid(employeeId)) return;
    const account = await this.authUserModel.findOne({ employeeId: new Types.ObjectId(employeeId) }).lean<AuthUserRecord>();
    if (!account) return;
    await this.revokeUserSessions(account._id);
    await this.authUserModel.updateOne({ _id: account._id }, { $set: { active: false } });
  }

  publicSession(user: AuthUserRecord): { user: AuthenticatedUser; accessToken: string } {
    return { user: this.toPublicUser(user), accessToken: this.createAccessToken(user) };
  }

  cookieHeader(rawToken: string, maxAgeMs = this.refreshTtlMs): string {
    const sameSite = this.cookieSameSite[0].toUpperCase() + this.cookieSameSite.slice(1);
    return `${this.cookieName}=${encodeURIComponent(rawToken)}; Max-Age=${Math.floor(maxAgeMs / 1000)}; Path=${this.cookiePath}; HttpOnly; SameSite=${sameSite}${this.cookieSecure ? "; Secure" : ""}`;
  }

  clearCookieHeader(): string {
    return this.cookieHeader("", 0);
  }

  getRefreshCookieName(): string {
    return this.cookieName;
  }

  private async issueSession(user: AuthUserRecord) {
    const refreshToken = this.createRefreshToken();
    await this.refreshSessionModel.create({ userId: user._id, familyId: randomUUID(), tokenHash: this.hashToken(refreshToken), expiresAt: new Date(Date.now() + this.refreshTtlMs) });
    return { ...this.publicSession(user), refreshToken };
  }

  private createAccessToken(user: AuthUserRecord): string {
    const now = Math.floor(Date.now() / 1000);
    const header = this.encode({ alg: "HS256", typ: "JWT" });
    const payload = this.encode({ sub: user._id.toString(), email: user.email, name: user.name, role: user.role, employeeId: user.employeeId?.toString() ?? null, iss: this.issuer, aud: this.audience, iat: now, exp: now + this.accessTtlSeconds });
    const signature = createHmac("sha256", this.accessSecret).update(`${header}.${payload}`).digest("base64url");
    return `${header}.${payload}.${signature}`;
  }

  private toPublicUser(user: AuthUserRecord): AuthenticatedUser {
    return { id: user._id.toString(), email: user.email, name: user.name, role: user.role, employeeId: user.employeeId?.toString() ?? null };
  }

  private createRefreshToken(): string {
    return randomBytes(48).toString("base64url");
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private encode(value: Record<string, unknown>): string {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.refreshSessionModel.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  private async revokeUserSessions(userId: Types.ObjectId): Promise<void> {
    await this.refreshSessionModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  private async canReuseDetachedAccount(account: AuthUserRecord, employeeId: Types.ObjectId): Promise<boolean> {
    if (!account.employeeId) return account.role === "employee" && !account.active;
    if (account.employeeId.toString() === employeeId.toString()) return true;
    const previousEmployee = await this.employeeModel.findById(account.employeeId).select("email").lean<{ email?: string }>();
    return !previousEmployee || previousEmployee.email?.toLowerCase() !== account.email.toLowerCase();
  }

  private loginRateKey(email: string, source: string): string {
    const digest = createHash("sha256").update(`${email}|${source || "unknown"}`).digest("hex");
    return `auth:login-failures:v1:${digest}`;
  }

  private async loginFailureCount(key: string): Promise<number> {
    const cached = await this.redis.get<number>(key);
    if (typeof cached === "number") return cached;
    const local = this.localLoginFailures.get(key);
    if (!local || local.resetAt <= Date.now()) {
      this.localLoginFailures.delete(key);
      return 0;
    }
    return local.count;
  }

  private async recordLoginFailure(key: string): Promise<number> {
    const redisCount = await this.redis.increment(key, this.loginFailureWindowSeconds);
    if (redisCount !== null) return redisCount;

    const now = Date.now();
    const existing = this.localLoginFailures.get(key);
    const record = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + this.loginFailureWindowSeconds * 1000 };
    record.count += 1;
    this.localLoginFailures.set(key, record);
    if (this.localLoginFailures.size > 10_000) {
      const oldestKey = this.localLoginFailures.keys().next().value;
      if (oldestKey) this.localLoginFailures.delete(oldestKey);
    }
    return record.count;
  }

  private async clearLoginFailures(key: string): Promise<void> {
    await this.redis.delete(key);
    this.localLoginFailures.delete(key);
  }

  private readPositiveNumber(key: string, fallback: number): number {
    const value = Number(this.config.get<string>(key, String(fallback)));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  private readSameSite(value: string): "lax" | "strict" | "none" {
    const normalised = value.toLowerCase();
    if (normalised === "strict" || normalised === "none") return normalised;
    return "lax";
  }

  private isDuplicateKey(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: number }).code === 11000);
  }
}
