import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const jwtService = new JwtService({ secret: 'test-secret' });
  const configService = new ConfigService({ JWT_SECRET: 'test-secret' });
  const guard = new JwtAuthGuard(jwtService, configService);

  const mockContext = (authorization?: string) => {
    const request: { headers: Record<string, string | undefined>; user?: unknown } = {
      headers: authorization !== undefined ? { authorization } : {},
    };
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
    return { ctx, request };
  };

  it('rejects requests without an Authorization header', async () => {
    const { ctx } = mockContext();
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects malformed Authorization headers', async () => {
    const { ctx } = mockContext('Basic abc123');
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects expired or tampered JWTs', async () => {
    const expired = await jwtService.signAsync(
      { sub: 'u-1', email: 'a@b.com', name: 'A' },
      { secret: 'test-secret', expiresIn: '-10s' },
    );
    const { ctx } = mockContext(`Bearer ${expired}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches verified claims to request.user even with extra bearer whitespace', async () => {
    const token = await jwtService.signAsync(
      { sub: 'u-1', email: 'demo@storedirectory.local', name: 'Demo' },
      { secret: 'test-secret', expiresIn: '15m' },
    );
    const { ctx, request } = mockContext(`  bearer   ${token}  `);

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toMatchObject({
      sub: 'u-1',
      email: 'demo@storedirectory.local',
      name: 'Demo',
    });
  });
});
