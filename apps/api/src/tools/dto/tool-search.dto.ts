import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TOOL_ACCESS_TYPES, type ToolAccessType } from './create-tool.dto.js';

export const TOOL_SEARCH_MAX_LIMIT = 200;
export const TOOL_SEARCH_DEFAULT_LIMIT = 50;

/** Query for GET /api/v1/tools/search. Every filter is optional and combined with AND. */
export class ToolSearchDto {
  /** Case-insensitive match on the tool name or description. */
  @IsOptional()
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsIn(TOOL_ACCESS_TYPES)
  accessType?: ToolAccessType;

  @IsOptional()
  @IsUUID('all')
  categoryId?: string;

  /** Comma-separated tag IDs. A tool matches when it has any of them. */
  @IsOptional()
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((id) => id.trim().toLowerCase())
          .filter(Boolean)
      : value,
  )
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  tagIds?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TOOL_SEARCH_MAX_LIMIT)
  limit?: number;

  /** Opaque value returned as nextCursor by the previous page. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}
