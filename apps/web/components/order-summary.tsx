import type { Booking } from '@ticketing/contracts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { UnsettledError } from '@/lib/api';
import { formatUsd, TIER_NAMES } from '@/lib/format';

interface Props {
  items: Booking['items'];
  simulatePaymentFailure: boolean;
  onSimulatePaymentFailureChange: (value: boolean) => void;
  onSubmit: () => void;
  isPending: boolean;
  booking?: Booking;
  error: Error | null;
}

export function OrderSummary(props: Props) {
  const { items, isPending } = props;
  const totalCents = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);

  return (
    <Card className="lg:sticky lg:top-6">
      <CardHeader>
        <CardTitle>Your order</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {items.length === 0 ? (
          <p className="text-muted-foreground">No tickets selected yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.tier} className="flex justify-between gap-4">
                <span>
                  {item.quantity} × {TIER_NAMES[item.tier]}
                </span>
                <span className="tabular-nums">
                  {formatUsd(item.quantity * item.unitPriceCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between border-t pt-4 text-base font-medium">
          <span>Total</span>
          <span className="tabular-nums">{formatUsd(totalCents)}</span>
        </div>
        <label className="flex items-center justify-between gap-4">
          Simulate a failed payment
          <Switch
            checked={props.simulatePaymentFailure}
            onCheckedChange={props.onSimulatePaymentFailureChange}
            disabled={isPending}
          />
        </label>
        <Button size="lg" disabled={isPending || items.length === 0} onClick={props.onSubmit}>
          {isPending ? 'Booking…' : 'Book and pay'}
        </Button>
        <div aria-live="polite">{!isPending && <Outcome {...props} />}</div>
      </CardContent>
    </Card>
  );
}

function Outcome({ booking, error }: Pick<Props, 'booking' | 'error'>) {
  if (error instanceof UnsettledError) {
    return (
      <Alert>
        <AlertTitle>We could not confirm your order</AlertTitle>
        <AlertDescription>
          {error.message} Press “Book and pay” again without changing the order. You will not be
          charged twice.
        </AlertDescription>
      </Alert>
    );
  }
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Booking not completed</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }
  if (booking) {
    return (
      <Alert>
        <AlertTitle>Booking confirmed</AlertTitle>
        <AlertDescription>Your tickets: {booking.tickets.join(', ')}</AlertDescription>
      </Alert>
    );
  }
  return null;
}
