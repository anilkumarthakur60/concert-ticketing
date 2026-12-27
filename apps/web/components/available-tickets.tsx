'use client';

import type { TierCode } from '@ticketing/contracts';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchTickets } from '@/lib/api';
import { TIER_NAMES } from '@/lib/format';

const TIERS = Object.keys(TIER_NAMES) as TierCode[];

export function AvailableTickets() {
  const tickets = useQuery({
    queryKey: ['tickets'],
    queryFn: fetchTickets,
    refetchInterval: 5000,
  });

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold tracking-tight">All available tickets</h2>
      {tickets.isPending && <Skeleton className="h-32" />}
      {tickets.isError && !tickets.data && (
        <p className="text-destructive">Tickets could not be loaded.</p>
      )}
      {tickets.data &&
        TIERS.map((tier) => {
          const inTier = tickets.data.filter((ticket) => ticket.tier === tier);
          return (
            <div key={tier}>
              <h3 className="mb-2 text-sm font-medium">
                {TIER_NAMES[tier]} ({inTier.length})
              </h3>
              {inTier.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sold out</p>
              ) : (
                <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                  {inTier.map((ticket) => (
                    <li key={ticket.id}>
                      <Badge variant="outline" className="tabular-nums">
                        {ticket.label}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
    </section>
  );
}
