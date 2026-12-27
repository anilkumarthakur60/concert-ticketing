import type {
  AvailableTicket,
  Booking,
  BookingErrorCode,
  CreateBookingRequest,
  TierAvailability,
} from '@ticketing/contracts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: BookingErrorCode,
  ) {
    super(message);
  }
}

export class UnsettledError extends Error {}

export interface BookingAttempt {
  userId: string;
  idempotencyKey: string;
  request: CreateBookingRequest;
}

async function send<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(`/api${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    throw new ApiError(response.status, message ?? 'The server is unavailable.', body?.code);
  }
  return { status: response.status, body };
}

export const fetchTiers = async () => (await send<TierAvailability[]>('/tiers')).body;

export const fetchTickets = async () => (await send<AvailableTicket[]>('/tickets')).body;

export const fetchBookings = async (userId: string) =>
  (await send<Booking[]>('/bookings', { headers: { 'X-User-Id': userId } })).body;

export async function placeBooking(attempt: BookingAttempt): Promise<Booking> {
  const result = await send<Booking>('/bookings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': attempt.userId,
      'Idempotency-Key': attempt.idempotencyKey,
    },
    body: JSON.stringify(attempt.request),
  }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) throw error;
    throw new UnsettledError('We could not reach the server.');
  });

  if (result.body.status === 'pending') {
    throw new UnsettledError('Your payment is still being processed.');
  }
  return result.body;
}
