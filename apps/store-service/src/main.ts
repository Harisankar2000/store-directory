import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import * as express from 'express';
import { existsSync } from 'fs';
import { Kafka } from 'kafkajs';
import { join } from 'path';
import { KAFKA_TOPICS } from '@app/common';
import { AppModule } from './app.module';

async function ensureTopicExists(brokers: string[], topic: string, logger: Logger) {
  const kafka = new Kafka({ clientId: 'store-service-admin', brokers });
  const admin = kafka.admin();
  await admin.connect();
  try {
    await admin.createTopics({
      topics: [{ topic, numPartitions: 1, replicationFactor: 1 }],
      waitForLeaders: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(`Topic check for ${topic}: ${message}`);
  } finally {
    await admin.disconnect();
  }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('StoreService');

  app.enableCors();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const publicCandidates = [
    join(process.cwd(), 'apps', 'store-service', 'public'),
    join(__dirname, '..', 'public'),
  ];
  const publicDir = publicCandidates.find((dir) => existsSync(dir));
  if (publicDir) {
    app.use('/', express.static(publicDir));
  }

  const brokers = configService
    .get<string>('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((b) => b.trim());

  await ensureTopicExists(brokers, KAFKA_TOPICS.USER_LOGGED_IN, logger);

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'store-service',
        brokers,
      },
      consumer: {
        groupId: 'store-service-group',
        allowAutoTopicCreation: true,
      },
    },
  });

  await app.startAllMicroservices();

  const port = Number(configService.get<string>('STORE_SERVICE_PORT', '3002'));
  await app.listen(port);
  logger.log(`Store service listening on http://localhost:${port}`);
}

bootstrap();
