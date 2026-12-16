import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Connection } from "mongoose";

import { RedisCacheService } from "../common/cache/redis-cache.service";

@Injectable()
export class HealthService {
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    private readonly redis: RedisCacheService,
  ) {}

  getStatus() {
    const mongodb = this.mongo.readyState === 1 ? "connected" : "disconnected";
    const redis = this.redis.isReady() ? "connected" : this.redis.status;
    const healthy = mongodb === "connected" && redis === "connected";

    return {
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      services: { mongodb, redis },
    };
  }
}
