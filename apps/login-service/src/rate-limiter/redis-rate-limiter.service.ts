import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
}

const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return { current, ttl }
`;

@Injectable()
export class RedisRateLimiterService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisRateLimiterService.name);
  private readonly redis: Redis;
  private readonly maxAttempts: number;
  private readonly windowSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.redis = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: Number(this.configService.get<string>('REDIS_PORT', '6379')),
      lazyConnect: true,
    });

    this.redis.on('error', (err) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });

    this.maxAttempts = Number(this.configService.get<string>('LOGIN_RATE_LIMIT_MAX', '5'));
    this.windowSeconds = Number(
      this.configService.get<string>('LOGIN_RATE_LIMIT_WINDOW_SEC', '60'),
    );
  }

  async consume(key: string): Promise<RateLimitResult> {
    const namespacedKey = `ratelimit:login:${key}`;
    const result = (await this.redis.eval(
      RATE_LIMIT_LUA,
      1,
      namespacedKey,
      String(this.windowSeconds),
    )) as [number, number];

    const attempts = Number(result[0]);
    const ttl = Math.max(Number(result[1]), 1);
    const allowed = attempts <= this.maxAttempts;

    return {
      allowed,
      remaining: Math.max(this.maxAttempts - attempts, 0),
      retryAfterSeconds: allowed ? 0 : ttl,
      limit: this.maxAttempts,
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
