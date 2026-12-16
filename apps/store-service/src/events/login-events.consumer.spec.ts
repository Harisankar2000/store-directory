import { LoginEventsConsumer } from './login-events.consumer';

describe('LoginEventsConsumer', () => {
  const makeConsumer = () => {
    const seen = new Set<string>();
    const savedAudits: any[] = [];

    const dataSource = {
      transaction: jest.fn(async (cb: (manager: any) => Promise<any>) => {
        const manager = {
          query: jest.fn(async (_sql: string, params: string[]) => {
            const eventId = params[0];
            if (seen.has(eventId)) {
              return [];
            }
            seen.add(eventId);
            return [{ event_id: eventId }];
          }),
          getRepository: jest.fn(() => ({
            create: (entity: any) => entity,
            save: jest.fn(async (entity: any) => {
              savedAudits.push(entity);
              return entity;
            }),
          })),
        };
        return cb(manager);
      }),
    };

    return { consumer: new LoginEventsConsumer(dataSource as any), savedAudits };
  };

  it('processes a new user.logged_in event once and ignores duplicate deliveries', async () => {
    const { consumer, savedAudits } = makeConsumer();
    const payload = JSON.stringify({
      eventId: 'evt-abc-123',
      userId: 'user-1',
      email: 'demo@storedirectory.local',
      ipAddress: '127.0.0.1',
      occurredAt: '2026-12-16T17:00:00.000Z',
    });

    const first = await consumer.handleUserLoggedIn(payload);
    const duplicate = await consumer.handleUserLoggedIn(payload);

    expect(first).toEqual({ processed: true, duplicate: false });
    expect(duplicate).toEqual({ processed: false, duplicate: true });
    expect(savedAudits).toHaveLength(1);
    expect(savedAudits[0].eventId).toBe('evt-abc-123');
  });

  it('handles Kafka Buffer and wrapped { value } message envelopes', async () => {
    const { consumer, savedAudits } = makeConsumer();

    const bufferPayload = Buffer.from(
      JSON.stringify({
        eventId: 'evt-buf-1',
        userId: 'user-1',
        email: 'demo@storedirectory.local',
        ipAddress: '127.0.0.1',
        occurredAt: 'invalid-date-string',
      }),
    );

    const wrappedPayload = {
      value: JSON.stringify({
        eventId: 'evt-wrap-2',
        userId: 'user-2',
        email: 'user2@storedirectory.local',
        ipAddress: '127.0.0.1',
        occurredAt: '2026-12-16T18:00:00.000Z',
      }),
    };

    expect(await consumer.handleUserLoggedIn(bufferPayload)).toEqual({
      processed: true,
      duplicate: false,
    });
    expect(await consumer.handleUserLoggedIn(wrappedPayload)).toEqual({
      processed: true,
      duplicate: false,
    });
    expect(savedAudits).toHaveLength(2);
    expect(Number.isNaN(savedAudits[0].occurredAt.getTime())).toBe(false);
  });

  it('ignores malformed or incomplete payloads safely', async () => {
    const { consumer, savedAudits } = makeConsumer();

    expect(await consumer.handleUserLoggedIn('not-json')).toEqual({
      processed: false,
      duplicate: false,
    });
    expect(await consumer.handleUserLoggedIn({ eventId: '   ', userId: 'u1', email: 'a@b.com' })).toEqual({
      processed: false,
      duplicate: false,
    });
    expect(savedAudits).toHaveLength(0);
  });
});
