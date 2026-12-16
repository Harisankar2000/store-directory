import { AuthController } from './auth.controller';

describe('AuthController', () => {
  const authService = {
    register: jest.fn(),
    login: jest.fn(async (_dto, ip) => ({ ip })),
  };

  const controller = new AuthController(authService as any);
  const res = {} as any;
  const dto = { email: 'demo@storedirectory.local', password: 'Demo@1234' };

  beforeEach(() => {
    authService.login.mockClear();
  });

  it('normalizes IPv6 loopback ::1 to 127.0.0.1', async () => {
    await controller.login(dto, { headers: {}, ip: '::1' } as any, res);
    expect(authService.login).toHaveBeenCalledWith(dto, '127.0.0.1', res);
  });

  it('strips ::ffff: prefix from IPv4-mapped IPv6 addresses', async () => {
    await controller.login(dto, { headers: {}, ip: '::ffff:192.168.1.40' } as any, res);
    expect(authService.login).toHaveBeenCalledWith(dto, '192.168.1.40', res);
  });

  it('uses the first client IP from x-forwarded-for', async () => {
    await controller.login(
      dto,
      { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, ip: '::1' } as any,
      res,
    );
    expect(authService.login).toHaveBeenCalledWith(dto, '203.0.113.9', res);
  });

  it('falls back to unknown when neither header nor req.ip is present', async () => {
    await controller.login(dto, { headers: {} } as any, res);
    expect(authService.login).toHaveBeenCalledWith(dto, 'unknown', res);
  });
});
