import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { BookingItem, CreateBookingRequest, TierCode } from '@ticketing/contracts';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const TIER_CODES: TierCode[] = ['VIP', 'FRONT_ROW', 'GA'];
const MAX_PER_TIER = 10;

export class BookingItemDto implements BookingItem {
  @ApiProperty({ enum: TIER_CODES })
  @IsIn(TIER_CODES)
  tier!: TierCode;

  @ApiProperty({ minimum: 1, maximum: MAX_PER_TIER, example: 2 })
  @IsInt()
  @Min(1)
  @Max(MAX_PER_TIER)
  quantity!: number;
}

export class CreateBookingDto implements CreateBookingRequest {
  @ApiProperty({ type: [BookingItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((item?: BookingItemDto) => item?.tier, {
    message: 'each tier may appear only once in items',
  })
  @ValidateNested({ each: true })
  @Type(() => BookingItemDto)
  items!: BookingItemDto[];

  @ApiPropertyOptional({ description: 'Makes the simulated payment fail', default: false })
  @IsOptional()
  @IsBoolean()
  simulatePaymentFailure?: boolean;
}
