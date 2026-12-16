import { BadRequestException, NotFoundException } from '@nestjs/common';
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

  it('trims store fields on create', async () => {
    const { service, storesRepo } = makeService();
    const created = await service.create({
      ownerName: '  Harisankar Sahoo  ',
      storeName: '  Harisankar Supermart  ',
      location: '  R city mall, Ghatkopar West, Mumbai  ',
      branchName: '  Station Road Branch  ',
    });

    expect(storesRepo.create).toHaveBeenCalledWith({
      ownerName: 'Harisankar Sahoo',
      storeName: 'Harisankar Supermart',
      location: 'R city mall, Ghatkopar West, Mumbai',
      branchName: 'Station Road Branch',
    });
    expect(created.id).toBe('store-1');
  });

  it('lists all stores ordered by updatedAt DESC when search query is blank', async () => {
    const { service, storesRepo } = makeService();
    await service.search('   ');

    expect(storesRepo.find).toHaveBeenCalledWith({
      order: { updatedAt: 'DESC', createdAt: 'DESC' },
    });
  });

  it('builds a case-insensitive ILIKE query with escaped wildcards across location and owner_name', async () => {
    const { service, qb } = makeService();
    await service.search('  Ghatkopar_100%  ');

    expect(qb.where).toHaveBeenCalledWith(
      "store.location ILIKE :pattern ESCAPE '\\' OR store.owner_name ILIKE :pattern ESCAPE '\\'",
      { pattern: '%Ghatkopar\\_100\\%%' },
    );
  });

  it('updates only supplied fields and throws on empty payload or missing store', async () => {
    const { service, storesRepo } = makeService();

    await expect(service.update('store-1', {})).rejects.toBeInstanceOf(BadRequestException);

    storesRepo.findOne.mockResolvedValueOnce(null);
    await expect(
      service.update('00000000-0000-0000-0000-000000000000', { branchName: 'New Branch' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    storesRepo.findOne.mockResolvedValueOnce({
      id: 'store-1',
      ownerName: 'Owner',
      storeName: 'Store',
      location: 'Old Loc',
      branchName: 'Old Branch',
    });
    const updated = await service.update('store-1', { location: '  Ghatkopar West  ' });
    expect(updated.location).toBe('Ghatkopar West');
    expect(updated.branchName).toBe('Old Branch');
  });

  it('throws NotFoundException when findOne does not find a store', async () => {
    const { service, storesRepo } = makeService();
    storesRepo.findOne.mockResolvedValueOnce(null);

    await expect(service.findOne('00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
