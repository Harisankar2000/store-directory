import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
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
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

@Injectable()
export class RedisRateLimiterService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisRateLimiterService.name);
  private readonly redis: Redis;
  private readonly maxAttempts: number;
  private readonly windowSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.redis = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: parsePositiveInt(this.configService.get<string>('REDIS_PORT'), 6379),
      lazyConnect: true,
    });

    this.redis.on('error', (err) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });

    this.maxAttempts = parsePositiveInt(
      this.configService.get<string>('LOGIN_RATE_LIMIT_MAX'),
      5,
    );
    this.windowSeconds = parsePositiveInt(
      this.configService.get<string>('LOGIN_RATE_LIMIT_WINDOW_SEC'),
      60,
    );
  }

  async consume(key: string): Promise<RateLimitResult> {
    const namespacedKey = `ratelimit:login:${key}`;
    let result: [number, number];

    try {
      result = (await this.redis.eval(
        RATE_LIMIT_LUA,
        1,
        namespacedKey,
        String(this.windowSeconds),
      )) as [number, number];
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Rate limiter Redis failure: ${message}`);
      throw new ServiceUnavailableException('Login rate limiter temporarily unavailable');
    }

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
