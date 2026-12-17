import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export const ACCESS = ['Free', 'Licensed', 'Subscription'] as const;
export const STATUS = ['Active', 'Inactive'] as const;
export const SORT = ['name', 'modified'] as const;
export type Access = (typeof ACCESS)[number];
export type Status = (typeof STATUS)[number];
export const PAGE_DEFAULT = 40;
export const PAGE_MAX = 100;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const flag = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class PageQuery {
  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PAGE_MAX)
  limit?: number;
}

export class ToolListQuery extends PageQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  category?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  department?: string;

  @IsOptional()
  @Transform(flag)
  @IsIn([true, false])
  archived?: boolean;

  @IsOptional()
  @IsIn(SORT)
  sort?: (typeof SORT)[number];

  @IsOptional()
  @IsIn(ACCESS)
  access?: Access;

  @IsOptional()
  @IsIn(STATUS)
  status?: Status;
}

export class ToolInput {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  category!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  department?: string;

  // null clears the website. IsOptional accepts both null and a missing value.
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  website?: string | null;

  @IsIn(ACCESS)
  access!: Access;

  @IsIn(STATUS)
  status!: Status;
}
