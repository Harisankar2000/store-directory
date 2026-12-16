import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisRateLimiterService } from './redis-rate-limiter.service';

describe('RedisRateLimiterService', () => {
  const createLimiter = (env: Record<string, string> = {}) => {
    const config = new ConfigService({
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6379',
      LOGIN_RATE_LIMIT_MAX: '5',
      LOGIN_RATE_LIMIT_WINDOW_SEC: '60',
      ...env,
    });
    const service = new RedisRateLimiterService(config);
    const evalSpy = jest.fn();
    (service as unknown as { redis: { eval: jest.Mock; quit: jest.Mock } }).redis = {
      eval: evalSpy,
      quit: jest.fn(async () => 'OK'),
    };
    return { service, evalSpy };
  };

  it('allows attempts up to limit and computes remaining count', async () => {
    const { service, evalSpy } = createLimiter();
    evalSpy.mockResolvedValueOnce([1, 60]).mockResolvedValueOnce([5, 45]);

    const first = await service.consume('127.0.0.1:a@b.com');
    const fifth = await service.consume('127.0.0.1:a@b.com');

    expect(first).toEqual({ allowed: true, remaining: 4, retryAfterSeconds: 0, limit: 5 });
    expect(fifth).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0, limit: 5 });
    expect(evalSpy).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'ratelimit:login:127.0.0.1:a@b.com',
      '60',
    );
  });

  it('blocks attempts exceeding limit and reports retryAfterSeconds', async () => {
    const { service, evalSpy } = createLimiter();
    evalSpy.mockResolvedValueOnce([6, 38]);

    const blocked = await service.consume('127.0.0.1:a@b.com');
    expect(blocked).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 38, limit: 5 });
  });

  it('falls back to safe defaults when env limits are invalid', async () => {
    const { service, evalSpy } = createLimiter({
      LOGIN_RATE_LIMIT_MAX: '-2',
      LOGIN_RATE_LIMIT_WINDOW_SEC: 'abc',
    });
    evalSpy.mockResolvedValueOnce([1, 60]);

    const res = await service.consume('127.0.0.1:a@b.com');
    expect(res.limit).toBe(5);
    expect(evalSpy.mock.calls[0][3]).toBe('60');
  });

  it('throws ServiceUnavailableException when Redis errors', async () => {
    const { service, evalSpy } = createLimiter();
    evalSpy.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(service.consume('127.0.0.1:a@b.com')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
