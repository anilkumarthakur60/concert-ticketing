'use client';

import type { CreateBookingRequest } from '@ticketing/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { type BookingAttempt, placeBooking, UnsettledError } from './api';

const MAX_RETRIES = 3;

export function usePlaceOrder(userId: string) {
  const queryClient = useQueryClient();
  const unsettled = useRef<BookingAttempt | null>(null);

  const mutation = useMutation({
    mutationFn: placeBooking,
    retry: (failures, error) => error instanceof UnsettledError && failures < MAX_RETRIES,
    retryDelay: 1000,
    networkMode: 'always',
    onSettled: (_booking, error, attempt) => {
      unsettled.current = error instanceof UnsettledError ? attempt : null;
      return queryClient.invalidateQueries();
    },
  });

  const placeOrder = (request: CreateBookingRequest, onSuccess: () => void) => {
    const previous = unsettled.current;
    const isRetry =
      previous?.userId === userId && JSON.stringify(previous.request) === JSON.stringify(request);
    const attempt = isRetry ? previous : { userId, request, idempotencyKey: crypto.randomUUID() };
    mutation.mutate(attempt, { onSuccess });
  };

  return { ...mutation, placeOrder };
}
