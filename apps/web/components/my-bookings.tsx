'use client';

import type { BookingStatus } from '@ticketing/contracts';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchBookings } from '@/lib/api';
import { formatDateTime, formatUsd, TIER_NAMES } from '@/lib/format';

const STATUS: Record<
  BookingStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' }
> = {
  confirmed: { label: 'Confirmed', variant: 'default' },
  pending: { label: 'Payment pending', variant: 'secondary' },
  failed: { label: 'Payment failed', variant: 'destructive' },
  expired: { label: 'Expired', variant: 'secondary' },
};

export function MyBookings({ userId }: { userId: string }) {
  const bookings = useQuery({
    queryKey: ['bookings', userId],
    queryFn: () => fetchBookings(userId),
  });

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold tracking-tight">My bookings</h2>
      {bookings.isPending && <Skeleton className="h-16" />}
      {bookings.isError && !bookings.data && (
        <p className="text-destructive">Bookings could not be loaded.</p>
      )}
      {bookings.data?.length === 0 && <p className="text-muted-foreground">Nothing booked yet.</p>}
      <ul className="divide-y">
        {bookings.data?.map((booking) => (
          <li key={booking.id} className="flex flex-wrap items-start justify-between gap-4 py-3">
            <div className="text-sm">
              <p className="font-medium">
                {booking.items
                  .map((item) => `${item.quantity} × ${TIER_NAMES[item.tier]}`)
                  .join(', ')}
              </p>
              <p className="text-muted-foreground">{formatDateTime(booking.createdAt)}</p>
              {booking.tickets.length > 0 && <p className="mt-1">{booking.tickets.join(', ')}</p>}
            </div>
            <div className="flex items-center gap-3">
              <Badge variant={STATUS[booking.status].variant}>{STATUS[booking.status].label}</Badge>
              <span className="tabular-nums">{formatUsd(booking.totalCents)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
