import type { TierCode } from '@ticketing/contracts';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
});

export const formatUsd = (cents: number) => usd.format(cents / 100);

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const TIER_NAMES: Record<TierCode, string> = {
  VIP: 'VIP',
  FRONT_ROW: 'Front Row',
  GA: 'General Admission',
};
