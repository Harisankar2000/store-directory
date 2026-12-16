import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '@app/common';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { User } from './entities/user.entity';
import { HealthController } from './health.controller';
import { RedisRateLimiterService } from './rate-limiter/redis-rate-limiter.service';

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
        entities: [User],
        synchronize: true,
      }),
    }),
    TypeOrmModule.forFeature([User]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'local-dev-secret-change-in-prod'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '15m') as never,
        },
      }),
    }),
    ClientsModule.registerAsync([
      {
        name: 'KAFKA_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.KAFKA,
          options: {
            client: {
              clientId: 'login-service',
              brokers: config
                .get<string>('KAFKA_BROKERS', 'localhost:9092')
                .split(',')
                .map((b) => b.trim()),
            },
            producerOnlyMode: true,
          },
        }),
      },
    ]),
  ],
  controllers: [AuthController, HealthController],
  providers: [AuthService, RedisRateLimiterService, JwtAuthGuard],
})
export class AppModule {}
