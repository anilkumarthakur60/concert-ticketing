'use client';

import type { TierCode } from '@ticketing/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AvailableTickets } from '@/components/available-tickets';
import { MyBookings } from '@/components/my-bookings';
import { OrderSummary } from '@/components/order-summary';
import { TierCard } from '@/components/tier-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchTiers } from '@/lib/api';
import { usePlaceOrder } from '@/lib/use-place-order';
import { USERS } from '@/lib/users';

type Quantities = Partial<Record<TierCode, number>>;

export function BookingPage() {
  const [userId, setUserId] = useState(USERS[0].value);
  const [quantities, setQuantities] = useState<Quantities>({});
  const [simulatePaymentFailure, setSimulatePaymentFailure] = useState(false);
  const tiers = useQuery({ queryKey: ['tiers'], queryFn: fetchTiers, refetchInterval: 5000 });
  const order = usePlaceOrder(userId);

  const items = (tiers.data ?? []).flatMap((tier) => {
    const quantity = quantities[tier.code] ?? 0;
    return quantity > 0 ? [{ tier: tier.code, quantity, unitPriceCents: tier.priceCents }] : [];
  });

  const submit = () =>
    order.placeOrder(
      {
        items: items.map(({ tier, quantity }) => ({ tier, quantity })),
        simulatePaymentFailure,
      },
      () => setQuantities({}),
    );

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Concert tickets</h1>
          <p className="mt-1 text-muted-foreground">
            Choose how many you need. We assign the next free tickets. Prices are in USD.
          </p>
        </div>
        <Select
          items={USERS}
          value={userId}
          disabled={order.isPending}
          onValueChange={(value) => {
            if (!value) return;
            setUserId(value);
            order.reset();
          }}
        >
          <SelectTrigger aria-label="Booking as" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {USERS.map((user) => (
              <SelectItem key={user.value} value={user.value}>
                {user.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>

      {tiers.isError && (
        <Alert variant="destructive">
          <AlertTitle>Availability could not be updated</AlertTitle>
          <AlertDescription>Check that the API is running. Trying again shortly.</AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Ticket tiers" className="flex flex-col gap-4">
          {tiers.isPending && [0, 1, 2].map((n) => <Skeleton key={n} className="h-24" />)}
          {tiers.data?.map((tier) => (
            <TierCard
              key={tier.code}
              tier={tier}
              quantity={quantities[tier.code] ?? 0}
              disabled={order.isPending}
              onChange={(quantity) => setQuantities({ ...quantities, [tier.code]: quantity })}
            />
          ))}
        </section>
        <OrderSummary
          items={items}
          simulatePaymentFailure={simulatePaymentFailure}
          onSimulatePaymentFailureChange={setSimulatePaymentFailure}
          onSubmit={submit}
          isPending={order.isPending}
          booking={order.data}
          error={order.error}
        />
      </div>

      <AvailableTickets />
      <MyBookings userId={userId} />
    </main>
  );
}
