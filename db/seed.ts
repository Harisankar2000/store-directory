import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { User } from '../apps/login-service/src/entities/user.entity';
import { LoginAuditLog } from '../apps/store-service/src/entities/login-audit.entity';
import { ProcessedEvent } from '../apps/store-service/src/entities/processed-event.entity';
import { Store } from '../apps/store-service/src/entities/store.entity';

const DEMO_USER = {
  name: 'Demo Admin',
  email: 'demo@storedirectory.local',
  password: 'Demo@1234',
};

const DEMO_STORES = [
  {
    storeName: 'Sahyadri Supermart',
    ownerName: 'Ramesh Deshmukh',
    location: 'Ghatkopar West, Mumbai',
    branchName: 'LBS Marg Branch',
  },
  {
    storeName: 'Nanda Dairy & Bakery',
    ownerName: 'Meena Ghatkopar',
    location: 'Andheri East, Mumbai',
    branchName: 'Chakala Branch',
  },
  {
    storeName: 'Metro Stationery House',
    ownerName: 'Vikram Joshi',
    location: 'ghatkopar east, Mumbai',
    branchName: 'Station Road Branch',
  },
  {
    storeName: 'Kaveri Electronics',
    ownerName: 'Suresh Ghatkopar',
    location: 'Powai, Mumbai',
    branchName: 'Hiranandani Gardens',
  },
  {
    storeName: 'Bandra Book Corner',
    ownerName: 'Ananya Nair',
    location: 'Bandra West, Mumbai',
    branchName: 'Hill Road Branch',
  },
  {
    storeName: 'Dadar Spice Emporium',
    ownerName: 'Prakash Kulkarni',
    location: 'Dadar West, Mumbai',
    branchName: 'Shivaji Park Branch',
  },
  {
    storeName: 'Harisankar Supermart',
    ownerName: 'Harisankar Sahoo',
    location: 'R city mall, Ghatkopar West, Mumbai',
    branchName: 'Station Road Branch',
  },
];

async function seed() {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.POSTGRES_HOST || 'localhost',
    port: Number(process.env.POSTGRES_PORT || '5432'),
    username: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'store_directory',
    entities: [User, Store, ProcessedEvent, LoginAuditLog],
    synchronize: true,
  });

  await dataSource.initialize();

  try {
    const userRepo = dataSource.getRepository(User);
    const existingUser = await userRepo.findOne({ where: { email: DEMO_USER.email } });
    if (!existingUser) {
      const passwordHash = await bcrypt.hash(DEMO_USER.password, 10);
      await userRepo.save(
        userRepo.create({
          name: DEMO_USER.name,
          email: DEMO_USER.email,
          passwordHash,
        }),
      );
      console.log(`Seeded demo user: ${DEMO_USER.email} / ${DEMO_USER.password}`);
    } else {
      console.log(`Demo user already exists: ${DEMO_USER.email}`);
    }

    const storeRepo = dataSource.getRepository(Store);
    const count = await storeRepo.count();
    if (count === 0) {
      await storeRepo.save(DEMO_STORES.map((s) => storeRepo.create(s)));
      console.log(`Seeded ${DEMO_STORES.length} demo stores.`);
    } else {
      console.log(`Stores table already has ${count} rows; skipping store seed.`);
    }
  } finally {
    await dataSource.destroy();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
