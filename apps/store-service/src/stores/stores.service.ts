import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoginAuditLog } from '../entities/login-audit.entity';
import { Store } from '../entities/store.entity';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private readonly storesRepo: Repository<Store>,
    @InjectRepository(LoginAuditLog)
    private readonly loginAuditRepo: Repository<LoginAuditLog>,
  ) {}

  async create(dto: CreateStoreDto): Promise<Store> {
    const store = this.storesRepo.create({
      ownerName: dto.ownerName.trim(),
      storeName: dto.storeName.trim(),
      location: dto.location.trim(),
      branchName: dto.branchName.trim(),
    });
    return this.storesRepo.save(store);
  }

  async update(id: string, dto: UpdateStoreDto): Promise<Store> {
    const hasChanges =
      dto.ownerName !== undefined ||
      dto.storeName !== undefined ||
      dto.location !== undefined ||
      dto.branchName !== undefined;

    if (!hasChanges) {
      throw new BadRequestException('At least one store field must be provided');
    }

    const store = await this.storesRepo.findOne({ where: { id } });
    if (!store) {
      throw new NotFoundException(`Store ${id} not found`);
    }

    if (dto.ownerName !== undefined) store.ownerName = dto.ownerName.trim();
    if (dto.storeName !== undefined) store.storeName = dto.storeName.trim();
    if (dto.location !== undefined) store.location = dto.location.trim();
    if (dto.branchName !== undefined) store.branchName = dto.branchName.trim();

    return this.storesRepo.save(store);
  }

  async search(query?: string): Promise<Store[]> {
    const term = query?.trim();
    if (!term) {
      return this.storesRepo.find({
        order: { updatedAt: 'DESC', createdAt: 'DESC' },
      });
    }

    const escaped = term.replace(/[\\%_]/g, '\\$&');
    const pattern = `%${escaped}%`;

    return this.storesRepo
      .createQueryBuilder('store')
      .where(
        "store.location ILIKE :pattern ESCAPE '\\' OR store.owner_name ILIKE :pattern ESCAPE '\\'",
        { pattern },
      )
      .orderBy('store.updated_at', 'DESC')
      .addOrderBy('store.created_at', 'DESC')
      .getMany();
  }

  async findOne(id: string): Promise<Store> {
    const store = await this.storesRepo.findOne({ where: { id } });
    if (!store) {
      throw new NotFoundException(`Store ${id} not found`);
    }
    return store;
  }

  async getRecentLoginAudits(limit = 25): Promise<LoginAuditLog[]> {
    return this.loginAuditRepo.find({
      order: { recordedAt: 'DESC' },
      take: limit,
    });
  }
}
