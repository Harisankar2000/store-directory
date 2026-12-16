export const KAFKA_TOPICS = {
  USER_LOGGED_IN: 'user.logged_in',
} as const;

export interface UserLoggedInEvent {
  eventId: string;
  userId: string;
  email: string;
  ipAddress: string;
  occurredAt: string;
}
