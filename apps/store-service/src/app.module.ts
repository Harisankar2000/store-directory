import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '@app/common';
import { LoginAuditLog } from './entities/login-audit.entity';
import { ProcessedEvent } from './entities/processed-event.entity';
import { Store } from './entities/store.entity';
import { LoginEventsConsumer } from './events/login-events.consumer';
import { HealthController } from './health.controller';
import { StoresController } from './stores/stores.controller';
import { StoresService } from './stores/stores.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', 'localhost'),
        port: Number(config.get<string>('POSTGRES_PORT', '5432')),
        username: config.get<string>('POSTGRES_USER', 'postgres'),
        password: config.get<string>('POSTGRES_PASSWORD', 'postgres'),
        database: config.get<string>('POSTGRES_DB', 'store_directory'),
        entities: [Store, ProcessedEvent, LoginAuditLog],
        synchronize: true,
      }),
    }),
    TypeOrmModule.forFeature([Store, ProcessedEvent, LoginAuditLog]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'local-dev-secret-change-in-prod'),
      }),
    }),
  ],
  controllers: [StoresController, LoginEventsConsumer, HealthController],
  providers: [StoresService, JwtAuthGuard],
})
export class AppModule {}
