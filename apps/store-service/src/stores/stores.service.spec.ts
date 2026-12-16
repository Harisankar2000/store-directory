import { NotFoundException } from '@nestjs/common';
import { StoresService } from './stores.service';

describe('StoresService', () => {
  const makeService = () => {
    const qb = {
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn(async () => []),
    };

    const storesRepo = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ id: 'store-1', ...v })),
      find: jest.fn(async () => []),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };

    const loginAuditRepo = {
      find: jest.fn(async () => []),
    };

    const service = new StoresService(storesRepo as any, loginAuditRepo as any);
    return { service, storesRepo, qb };
  };

  it('builds a case-insensitive ILIKE query across location and owner_name', async () => {
    const { service, qb } = makeService();
    await service.search('Ghatkopar');

    expect(qb.where).toHaveBeenCalledWith(
      'store.location ILIKE :pattern OR store.owner_name ILIKE :pattern',
      { pattern: '%Ghatkopar%' },
    );
  });

  it('throws NotFoundException when updating a missing store', async () => {
    const { service, storesRepo } = makeService();
    storesRepo.findOne.mockResolvedValue(null);

    await expect(
      service.update('00000000-0000-0000-0000-000000000000', { branchName: 'New Branch' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
