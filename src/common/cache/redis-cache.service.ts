import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheService.name);
  private readonly client: Redis;
  private readonly defaultTtlSeconds: number;
  private lastUnavailableLogAt = 0;

  constructor(config: ConfigService) {
    const redisUrl = config.getOrThrow<string>("REDIS_URL");
    this.defaultTtlSeconds = config.get<number>("CACHE_TTL_SECONDS", 300);
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
    });
    this.client.on("error", (error: Error) => {
      this.logUnavailable(error.message);
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch (error) {
      this.logUnavailable(`cache disabled until the next connection attempt: ${this.errorMessage(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== "end") {
      await this.client.quit().catch(() => this.client.disconnect());
    }
  }

  get status(): string {
    return this.client.status;
  }

  isReady(): boolean {
    return this.client.status === "ready";
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.isReady()) return null;

    try {
      const value = await this.client.get(key);
      return value ? (JSON.parse(value) as T) : null;
    } catch (error) {
      this.logger.warn(`Redis read failed for ${key}: ${this.errorMessage(error)}`);
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds = this.defaultTtlSeconds): Promise<void> {
    if (!this.isReady()) return;

    try {
      await this.client.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch (error) {
      this.logger.warn(`Redis write failed for ${key}: ${this.errorMessage(error)}`);
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.isReady()) return;

    try {
      await this.client.del(key);
    } catch (error) {
      this.logger.warn(`Redis delete failed for ${key}: ${this.errorMessage(error)}`);
    }
  }

  async increment(key: string, ttlSeconds: number): Promise<number | null> {
    if (!this.isReady()) return null;

    try {
      const count = await this.client.incr(key);
      if (count === 1) await this.client.expire(key, ttlSeconds);
      return count;
    } catch (error) {
      this.logger.warn(`Redis increment failed for ${key}: ${this.errorMessage(error)}`);
      return null;
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : "unknown error";
  }

  private logUnavailable(message: string): void {
    const now = Date.now();
    if (now - this.lastUnavailableLogAt < 30_000) return;
    this.lastUnavailableLogAt = now;
    this.logger.warn(`Redis unavailable: ${message}`);
  }
}
