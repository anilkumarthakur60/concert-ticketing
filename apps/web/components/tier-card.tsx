import type { TierAvailability } from '@ticketing/contracts';
import { MinusIcon, PlusIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatUsd } from '@/lib/format';

const MAX_PER_TIER = 10;

interface Props {
  tier: TierAvailability;
  quantity: number;
  disabled: boolean;
  onChange: (quantity: number) => void;
}

export function TierCard({ tier, quantity, disabled, onChange }: Props) {
  const soldOut = tier.available === 0;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-medium">{tier.name}</h2>
            <Badge variant={soldOut ? 'destructive' : 'secondary'}>
              {soldOut ? 'Sold out' : `${tier.available} of ${tier.total} left`}
            </Badge>
          </div>
          <p className="mt-1 text-muted-foreground">{formatUsd(tier.priceCents)} per ticket</p>
          {quantity > tier.available && (
            <p className="mt-1 text-destructive">Fewer tickets are left than you selected.</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon-lg"
            aria-label={`Remove one ${tier.name} ticket`}
            disabled={disabled || quantity === 0}
            onClick={() => onChange(quantity - 1)}
          >
            <MinusIcon />
          </Button>
          <output
            aria-label={`${tier.name} quantity`}
            className="w-6 text-center text-lg tabular-nums"
          >
            {quantity}
          </output>
          <Button
            variant="outline"
            size="icon-lg"
            aria-label={`Add one ${tier.name} ticket`}
            disabled={disabled || quantity >= Math.min(tier.available, MAX_PER_TIER)}
            onClick={() => onChange(quantity + 1)}
          >
            <PlusIcon />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
