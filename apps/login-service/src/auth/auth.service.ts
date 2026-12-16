import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ClientKafka } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { lastValueFrom, timeout } from 'rxjs';
import { Repository } from 'typeorm';
import { KAFKA_TOPICS, UserLoggedInEvent } from '@app/common';
import { User } from '../entities/user.entity';
import { RedisRateLimiterService } from '../rate-limiter/redis-rate-limiter.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const DUMMY_BCRYPT_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8H6kE4k6b6O0o9T2cE8Q5z3c5l9j5e';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly rateLimiter: RedisRateLimiterService,
    @Inject('KAFKA_CLIENT')
    private readonly kafkaClient: ClientKafka,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.kafkaClient.connect();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Kafka initial connection deferred: ${message}`);
    }
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.usersRepo.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = this.usersRepo.create({
      name: dto.name.trim(),
      email,
      passwordHash,
    });

    try {
      const saved = await this.usersRepo.save(user);
      return {
        id: saved.id,
        name: saved.name,
        email: saved.email,
        createdAt: saved.createdAt,
      };
    } catch (err) {
      const code = (err as { code?: string; driverError?: { code?: string } })?.code
        ?? (err as { driverError?: { code?: string } })?.driverError?.code;
      if (code === '23505') {
        throw new ConflictException('Email is already registered');
      }
      throw err;
    }
  }

  async login(dto: LoginDto, ipAddress: string, res: Response) {
    const email = dto.email.trim().toLowerCase();
    const rateLimitKey = `${ipAddress}:${email}`;
    const rate = await this.rateLimiter.consume(rateLimitKey);

    res.setHeader('X-RateLimit-Limit', String(rate.limit));
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));

    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many login attempts. Try again in ${rate.retryAfterSeconds} seconds.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.usersRepo.findOne({ where: { email } });
    if (!user) {
      await bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const expiresIn = this.configService.get<string>('JWT_EXPIRES_IN', '15m');
    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
      },
      {
        secret: this.configService.get<string>('JWT_SECRET', 'local-dev-secret-change-in-prod'),
        expiresIn: expiresIn as never,
      },
    );

    const event: UserLoggedInEvent = {
      eventId: randomUUID(),
      userId: user.id,
      email: user.email,
      ipAddress,
      occurredAt: new Date().toISOString(),
    };

    try {
      await lastValueFrom(
        this.kafkaClient
          .emit(KAFKA_TOPICS.USER_LOGGED_IN, {
            key: user.id,
            value: JSON.stringify(event),
          })
          .pipe(timeout(3000)),
      );
      this.logger.log(`Published ${KAFKA_TOPICS.USER_LOGGED_IN} event ${event.eventId} for ${user.email}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to publish ${KAFKA_TOPICS.USER_LOGGED_IN}: ${message}`);
    }

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    };
  }
}
