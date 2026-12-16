import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '@app/common';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';

describe('StoresController (HTTP)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  const storesService = {
    create: jest.fn(async (dto) => ({ id: '11111111-1111-4111-8111-111111111111', ...dto })),
    search: jest.fn(async () => []),
    findOne: jest.fn(async (id) => ({ id, storeName: 'Demo' })),
    update: jest.fn(async (id, dto) => ({ id, ...dto })),
    getRecentLoginAudits: jest.fn(async () => []),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      controllers: [StoresController],
      providers: [
        { provide: StoresService, useValue: storesService },
        { provide: ConfigService, useValue: new ConfigService({ JWT_SECRET: 'test-secret' }) },
        JwtAuthGuard,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks unauthenticated requests with 401', async () => {
    await request(app.getHttpServer()).get('/stores').expect(401);
  });

  it('rejects whitespace-only fields and unknown properties on POST /stores', async () => {
    const token = await jwtService.signAsync({ sub: 'u1', email: 'a@b.com', name: 'A' });

    await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ownerName: '   ',
        storeName: 'Store',
        location: 'Ghatkopar',
        branchName: 'Main',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ownerName: 'Owner',
        storeName: 'Store',
        location: 'Ghatkopar',
        branchName: 'Main',
        extraField: 'not-allowed',
      })
      .expect(400);
  });

  it('rejects invalid UUID params on GET /stores/:id', async () => {
    const token = await jwtService.signAsync({ sub: 'u1', email: 'a@b.com', name: 'A' });

    await request(app.getHttpServer())
      .get('/stores/not-a-uuid')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('accepts valid JWT and forwards trimmed query/body to StoresService', async () => {
    const token = await jwtService.signAsync({ sub: 'u1', email: 'a@b.com', name: 'A' });

    await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ownerName: '  Harisankar Sahoo  ',
        storeName: '  Harisankar Supermart  ',
        location: '  R city mall, Ghatkopar West, Mumbai  ',
        branchName: '  Station Road Branch  ',
      })
      .expect(201);

    expect(storesService.create).toHaveBeenCalledWith({
      ownerName: 'Harisankar Sahoo',
      storeName: 'Harisankar Supermart',
      location: 'R city mall, Ghatkopar West, Mumbai',
      branchName: 'Station Road Branch',
    });

    await request(app.getHttpServer())
      .get('/stores?q=ghatkopar')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(storesService.search).toHaveBeenCalledWith('ghatkopar');
  });
});
