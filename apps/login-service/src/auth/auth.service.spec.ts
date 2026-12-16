import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { of } from 'rxjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const makeMocks = () => {
    const usersRepo = {
      findOne: jest.fn(),
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ id: 'user-1', createdAt: new Date(), ...v })),
    };

    const jwtService = {
      signAsync: jest.fn(async () => 'signed.jwt.token'),
    } as unknown as JwtService;

    const configService = new ConfigService({
      JWT_SECRET: 'test-secret',
      JWT_EXPIRES_IN: '15m',
    });

    const rateLimiter = {
      consume: jest.fn(async () => ({
        allowed: true,
        remaining: 4,
        retryAfterSeconds: 0,
        limit: 5,
      })),
    };

    const kafkaClient = {
      connect: jest.fn(async () => undefined),
      emit: jest.fn(() => of(true)),
    };

    const res = {
      setHeader: jest.fn(),
    } as any;

    const service = new AuthService(
      usersRepo as any,
      jwtService,
      configService,
      rateLimiter as any,
      kafkaClient as any,
    );

    return { service, usersRepo, jwtService, rateLimiter, kafkaClient, res };
  };

  it('registers a user with a bcrypt hashed password', async () => {
    const { service, usersRepo } = makeMocks();
    usersRepo.findOne.mockResolvedValue(null);

    const created = await service.register({
      name: 'Alice',
      email: 'Alice@Example.com',
      password: 'Password123',
    });

    expect(created.email).toBe('alice@example.com');
    const savedArg = usersRepo.save.mock.calls[0][0];
    expect(savedArg.passwordHash).not.toBe('Password123');
    await expect(bcrypt.compare('Password123', savedArg.passwordHash)).resolves.toBe(true);
  });

  it('issues a short-lived JWT and emits user.logged_in event on valid login', async () => {
    const { service, usersRepo, kafkaClient, res } = makeMocks();
    const hash = await bcrypt.hash('Demo@1234', 10);
    usersRepo.findOne.mockResolvedValue({
      id: 'u-123',
      name: 'Demo User',
      email: 'demo@storedirectory.local',
      passwordHash: hash,
    });

    const result = await service.login(
      { email: 'demo@storedirectory.local', password: 'Demo@1234' },
      '127.0.0.1',
      res,
    );

    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.expiresIn).toBe('15m');
    expect(kafkaClient.emit).toHaveBeenCalledTimes(1);
    const [topic, message] = (kafkaClient.emit as jest.Mock).mock.calls[0];
    expect(topic).toBe('user.logged_in');
    const parsed = JSON.parse(message.value);
    expect(parsed.userId).toBe('u-123');
    expect(parsed.email).toBe('demo@storedirectory.local');
    expect(parsed.eventId).toBeTruthy();
  });

  it('throws 429 when Redis rate limiter blocks login attempt', async () => {
    const { service, rateLimiter, res } = makeMocks();
    rateLimiter.consume.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 42,
      limit: 5,
    });

    await expect(
      service.login(
        { email: 'demo@storedirectory.local', password: 'wrong' },
        '127.0.0.1',
        res,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });

    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '42');
  });
});
