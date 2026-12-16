import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { DataSource } from 'typeorm';
import { KAFKA_TOPICS, UserLoggedInEvent } from '@app/common';
import { LoginAuditLog } from '../entities/login-audit.entity';

@Controller()
export class LoginEventsConsumer {
  private readonly logger = new Logger(LoginEventsConsumer.name);

  constructor(private readonly dataSource: DataSource) {}

  @EventPattern(KAFKA_TOPICS.USER_LOGGED_IN)
  async handleUserLoggedIn(@Payload() rawMessage: unknown) {
    const event = this.parseEvent(rawMessage);
    if (
      !event ||
      typeof event.eventId !== 'string' ||
      !event.eventId.trim() ||
      typeof event.userId !== 'string' ||
      !event.userId.trim() ||
      typeof event.email !== 'string' ||
      !event.email.trim()
    ) {
      this.logger.warn(`Ignoring malformed ${KAFKA_TOPICS.USER_LOGGED_IN} payload`);
      return { processed: false, duplicate: false };
    }

    return this.processIdempotently(event);
  }

  async processIdempotently(
    event: UserLoggedInEvent,
  ): Promise<{ processed: boolean; duplicate: boolean }> {
    return this.dataSource.transaction(async (manager) => {
      const inserted = await manager.query(
        `INSERT INTO processed_events (event_id, event_type)
         VALUES ($1, $2)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [event.eventId, KAFKA_TOPICS.USER_LOGGED_IN],
      );

      if (!Array.isArray(inserted) || inserted.length === 0) {
        this.logger.warn(`Duplicate ${KAFKA_TOPICS.USER_LOGGED_IN} event ignored: ${event.eventId}`);
        return { processed: false, duplicate: true };
      }

      const parsedDate = event.occurredAt ? new Date(event.occurredAt) : new Date();
      const occurredAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

      const auditRepo = manager.getRepository(LoginAuditLog);
      await auditRepo.save(
        auditRepo.create({
          eventId: event.eventId,
          userId: event.userId,
          email: event.email,
          ipAddress: event.ipAddress || 'unknown',
          occurredAt,
        }),
      );

      this.logger.log(
        `Processed ${KAFKA_TOPICS.USER_LOGGED_IN} event ${event.eventId} for ${event.email}`,
      );
      return { processed: true, duplicate: false };
    });
  }

  private parseEvent(raw: unknown): UserLoggedInEvent | null {
    if (!raw) return null;

    if (Buffer.isBuffer(raw)) {
      return this.parseEvent(raw.toString('utf8'));
    }

    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as UserLoggedInEvent;
      } catch {
        return null;
      }
    }

    if (typeof raw === 'object') {
      const record = raw as Record<string, unknown>;
      if ('value' in record && record.value !== undefined) {
        return this.parseEvent(record.value);
      }
      return record as unknown as UserLoggedInEvent;
    }

    return null;
  }
}
