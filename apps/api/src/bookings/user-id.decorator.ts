import { BadRequestException, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const userId = context.switchToHttp().getRequest<Request>().header('x-user-id');
  if (!userId || !/^[\w-]{1,64}$/.test(userId)) {
    throw new BadRequestException('A valid X-User-Id header is required');
  }
  return userId;
});
