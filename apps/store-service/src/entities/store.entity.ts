import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'stores' })
export class Store {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'owner_name', type: 'varchar', length: 150 })
  ownerName!: string;

  @Column({ name: 'store_name', type: 'varchar', length: 150 })
  storeName!: string;

  @Index()
  @Column({ type: 'varchar', length: 200 })
  location!: string;

  @Column({ name: 'branch_name', type: 'varchar', length: 150 })
  branchName!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
