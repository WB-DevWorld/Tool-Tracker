import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CollectionVisibility } from '../generated/prisma/client.js';

const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CollectionDto {
  // Creation requires a name; PATCH validates it only when supplied.
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined, {
    groups: ['update'],
  })
  @Transform(trim)
  @IsString({ always: true })
  @IsNotEmpty({ always: true })
  @MaxLength(120, { always: true })
  name!: string;

  @Transform(trim)
  @IsOptional({ always: true })
  @IsString({ always: true })
  @MaxLength(1500, { always: true })
  description?: string | null;

  @ValidateIf((_object: unknown, value: unknown) => value !== undefined, {
    always: true,
  })
  @IsEnum(CollectionVisibility, { always: true })
  visibility?: CollectionVisibility;

  // Owner settings. They take effect while the collection is public.
  // null is rejected: these switches are never cleared, only turned off.
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined, {
    always: true,
  })
  @IsBoolean({ always: true })
  allowContributions?: boolean;

  // null is rejected: these switches are never cleared, only turned off.
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined, {
    always: true,
  })
  @IsBoolean({ always: true })
  commentsEnabled?: boolean;
}

export class CommentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body!: string;
}
