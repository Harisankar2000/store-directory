import { LoginEventsConsumer } from './login-events.consumer';

describe('LoginEventsConsumer', () => {
  it('processes a new user.logged_in event once and ignores duplicate deliveries', async () => {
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

    const consumer = new LoginEventsConsumer(dataSource as any);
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
});
