export type TierCode = 'VIP' | 'FRONT_ROW' | 'GA';

export interface TierAvailability {
  code: TierCode;
  name: string;
  priceCents: number;
  total: number;
  available: number;
}

export interface AvailableTicket {
  id: number;
  label: string;
  tier: TierCode;
}

export interface BookingItem {
  tier: TierCode;
  quantity: number;
}

export interface CreateBookingRequest {
  items: BookingItem[];
  simulatePaymentFailure?: boolean;
}

export type BookingStatus = 'pending' | 'confirmed' | 'failed' | 'expired';

export interface Booking {
  id: string;
  status: BookingStatus;
  totalCents: number;
  createdAt: string;
  items: (BookingItem & { unitPriceCents: number })[];
  tickets: string[];
}

export type BookingErrorCode =
  'INSUFFICIENT_TICKETS' | 'PAYMENT_FAILED' | 'BOOKING_EXPIRED' | 'IDEMPOTENCY_KEY_REUSED';
