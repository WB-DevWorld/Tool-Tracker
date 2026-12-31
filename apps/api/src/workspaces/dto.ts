import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { DRAFT_KINDS, type DraftKind } from './drafts.js';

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
  @Transform(flag)
  @IsIn([true, false])
  favorite?: boolean;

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

  // Every department that uses the tool. When given, the first is also
  // stored as department.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
      : value,
  )
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(160, { each: true })
  departments?: string[];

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

  // A branch of the workspace, or null for none. Omit to keep the current
  // one (none on create).
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  branch?: string | null;

  // Who is responsible. Omit to keep the current one (none on create).
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  assigneeId?: string | null;
}

export const SUBSCRIPTION_STATUS = ['Active', 'Paused', 'Cancelled'] as const;
export const CYCLES = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'] as const;
export type SubscriptionStatusName = (typeof SUBSCRIPTION_STATUS)[number];
export type Cycle = (typeof CYCLES)[number];
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const AMOUNT = /^(0|[1-9][0-9]{0,13})([.][0-9]{1,6})?$/;

export const AMOUNT_BASES = [
  'Exact',
  'Estimate',
  'Variable',
  'Range',
  'Unknown',
  'Percentage',
] as const;
export type AmountBasisName = (typeof AMOUNT_BASES)[number];

export class MoneyInput {
  @IsString()
  @Matches(/^(0|[1-9][0-9]{0,13})([.][0-9]{1,6})?$/)
  amount!: string;

  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}

export class SubscriptionInput {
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

  // Omitted or null: an independent subscription.
  @IsOptional()
  @IsUUID()
  toolId?: string | null;

  @IsIn(SUBSCRIPTION_STATUS)
  status!: SubscriptionStatusName;

  @IsDefined()
  @ValidateNested()
  @Type(() => MoneyInput)
  cost!: MoneyInput;

  @IsIn(CYCLES)
  cycle!: Cycle;

  @IsString()
  @Matches(DATE)
  renewal!: string;

  // The last day to cancel, on or before the renewal. Null: none. Omit to
  // keep the current one, which moves with the renewal date.
  @IsOptional()
  @IsString()
  @Matches(DATE)
  cancelBy?: string | null;

  // The last day of a trial. Null: none. Omit to keep the current one.
  @IsOptional()
  @IsString()
  @Matches(DATE)
  trialEnds?: string | null;

  // Whether it renews by itself. Null: not known. Omit to keep the current
  // answer.
  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean | null;

  // The plan or tier name; may be blank, as in the tracker.
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  plan!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  seats!: number;

  // How certain the cost is. Omitted: Exact.
  @IsOptional()
  @IsIn(AMOUNT_BASES)
  basis?: AmountBasisName;

  // Range plans: the most a period can cost; cost is the least.
  @IsOptional()
  @IsString()
  @Matches(AMOUNT)
  upper?: string;

  // Percentage plans: the rate, and the base it applies to. The cost is
  // worked out on the server from these two.
  @IsOptional()
  @IsString()
  @Matches(/^(100([.]0{1,2})?|[0-9]{1,2}([.][0-9]{1,2})?)$/)
  rate?: string;

  @IsOptional()
  @IsString()
  @Matches(AMOUNT)
  baseAmount?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === 'string' ? v.trim() : v))
      : value,
  )
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(160, { each: true })
  departments?: string[];

  // A branch of the workspace, or null for none. Omit to keep the current
  // one (none on create).
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  branch?: string | null;

  // Who is responsible. Omit to keep the current one (none on create).
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  assigneeId?: string | null;
}

export class SubscriptionListQuery extends PageQuery {
  @IsOptional()
  @Transform(flag)
  @IsIn([true, false])
  favorite?: boolean;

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
  @IsUUID()
  toolId?: string;

  @IsOptional()
  @IsIn(SUBSCRIPTION_STATUS)
  status?: SubscriptionStatusName;

  @IsOptional()
  @IsString()
  @Matches(DATE)
  dueBy?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;
}

export class PaymentInput {
  @IsString()
  @Matches(DATE)
  date!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => MoneyInput)
  amount!: MoneyInput;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

// One settlement of the current period: a payment toward its bill, or a
// waiver of whatever is left. Currency is the subscription's.
export class SettlementInput {
  @IsString()
  @Matches(DATE)
  date!: string;

  @IsString()
  @Matches(AMOUNT)
  amount!: string;

  // The bill for this period, when the plan's amount is not exact.
  @IsOptional()
  @IsString()
  @Matches(AMOUNT)
  actual?: string;

  // For a percentage plan, the base this period's bill was worked out from.
  @IsOptional()
  @IsString()
  @Matches(AMOUNT)
  billBase?: string;

  @IsOptional()
  @IsBoolean()
  waive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

export class ReversalInput {
  @IsString()
  @Matches(DATE)
  date!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  reason!: string;
}

export class RenewalInput {
  @IsString()
  @Matches(DATE)
  expectedDue!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentInput)
  payment?: PaymentInput;

  @IsOptional()
  @IsUUID()
  existingPaymentId?: string;
}

export class OverviewQuery {
  @IsOptional()
  @IsString()
  @Matches(DATE)
  asOf?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE)
  until?: string;
}

export const KINDS = ['tool', 'subscription', 'record'] as const;

export class TargetInput {
  @IsIn(KINDS)
  kind!: (typeof KINDS)[number];

  @IsUUID()
  id!: string;
}

// Files of one item.
export class AttachmentQuery extends TargetInput {}

// A new file for an item, or the receipt for one of its payments.
export class AttachmentUploadQuery extends TargetInput {
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(400)
  name!: string;
}

export class RevisionTargetInput extends TargetInput {
  @IsInt()
  @Min(1)
  revision!: number;
}

export class FavoriteInput {
  @IsDefined()
  @ValidateNested()
  @Type(() => TargetInput)
  target!: TargetInput;

  @IsBoolean()
  favorite!: boolean;
}

export class ArchiveInput {
  @IsIn(['archive', 'restore'])
  action!: 'archive' | 'restore';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RevisionTargetInput)
  targets!: RevisionTargetInput[];
}

export const ROLES = ['Supervisor', 'Staff', 'Viewer'] as const;
export type RoleName = (typeof ROLES)[number];

export class WorkspaceInput {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  timeZone?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  defaultCurrency?: string;
}

export class RoleInput {
  @IsIn(ROLES)
  role!: RoleName;
}

// An invitation link: the role it grants, and optionally who it is meant
// for and the branch and department they start in.
export class InvitationInput extends RoleInput {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  branch?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  department?: string;
}

// Any of a member's role, branch and department. Null clears the branch or
// department.
export class MemberInput {
  @IsOptional()
  @IsIn(ROLES)
  role?: RoleName;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  branch?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  department?: string | null;
}

export class BranchesInput {
  @IsArray()
  @ArrayMaxSize(100)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
      : value,
  )
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(80, { each: true })
  branches!: string[];
}

export class AcceptInput {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;
}

// ---- Templates and records ----

export const RECORD_STATUS = ['Draft', 'Complete'] as const;
export type RecordStatusName = (typeof RECORD_STATUS)[number];

export class TemplateListQuery extends PageQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Transform(flag)
  @IsIn([true, false])
  archived?: boolean;
}

// The fields are checked in definitions.ts, which reports each problem with a
// JSON pointer.
export class TemplateInput {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsArray()
  fields!: unknown[];

  // Top-level field ids shown on record cards, in order. Omitted or null
  // shows the first two fields.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  featured?: string[] | null;

  // A form for one record only: it is kept for that record but never becomes
  // the template's latest version, and staff may make one.
  @IsOptional()
  @IsBoolean()
  recordOnly?: boolean;
}

export class TemplateCreateInput extends TemplateInput {
  // Fixed at creation and unique in the workspace.
  @IsOptional()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
  key?: string;
}

export class TemplateArchiveInput {
  @IsBoolean()
  archived!: boolean;
}

export class RecordListQuery extends PageQuery {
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
  @IsUUID()
  templateId?: string;

  @IsOptional()
  @IsIn(RECORD_STATUS)
  status?: RecordStatusName;

  @IsOptional()
  @Transform(flag)
  @IsIn([true, false])
  archived?: boolean;

  @IsOptional()
  @Transform(flag)
  @IsIn([true, false])
  favorite?: boolean;

  // The approval queue: for example review=Submitted.
  @IsOptional()
  @IsIn(['Open', 'Submitted', 'Returned', 'Approved'])
  review?: 'Open' | 'Submitted' | 'Returned' | 'Approved';

  @IsOptional()
  @IsIn(SORT)
  sort?: (typeof SORT)[number];

  // "me", "none" (the supervisor queue) or a member's user ID.
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  assignee?: string;
}

export class RecordInput {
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

  // Every department the record concerns. When given, the first is also
  // stored as department.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
      : value,
  )
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(160, { each: true })
  departments?: string[];

  @IsUUID()
  templateId!: string;

  @IsInt()
  @Min(1)
  templateVersion!: number;

  // Checked against the pinned template version in definitions.ts.
  @IsObject()
  values!: Record<string, unknown>;

  @IsIn(RECORD_STATUS)
  status!: RecordStatusName;

  // The follow-up, its progress and completed rounds are checked in
  // followups.ts against the pinned template version.
  @IsOptional()
  @IsObject()
  followUp?: Record<string, unknown> | null;

  @IsOptional()
  @IsObject()
  progress?: Record<string, unknown> | null;

  @IsOptional()
  @IsArray()
  occurrences?: unknown[];

  // The tool, subscription or record this one was logged against.
  @IsOptional()
  @ValidateNested()
  @Type(() => TargetInput)
  related?: TargetInput | null;

  // Omit to keep the current assignee (or, on create, the default). Null puts
  // the record in the supervisor queue.
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  assigneeId?: string | null;

  // A branch of the workspace, or null for none. Omit to keep the current
  // one (none on create).
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  branch?: string | null;
}

export const REVIEW_ACTIONS = [
  'Submit',
  'Approve',
  'Return',
  'Reopen',
  'Withdraw',
] as const;
export const REVIEW_STATES = [
  'Open',
  'Submitted',
  'Returned',
  'Approved',
] as const;
export type ReviewStateName = (typeof REVIEW_STATES)[number];

export class ReviewInput {
  @IsIn(REVIEW_ACTIONS)
  action!: (typeof REVIEW_ACTIONS)[number];

  // Required to return or reopen a record: what needs to change.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class MemberRemovalQuery {
  // Who takes over the leaving member's open records. Omit to leave them in
  // the supervisor queue.
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  handTo?: string;
}

// ---- Collections ----

export class CollectionInput {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsString()
  @Matches(/^#[0-9a-fA-F]{3,8}$/)
  color!: string;

  @IsOptional()
  @IsBoolean()
  listed?: boolean;

  // Members may add tools while the collection is listed.
  @IsOptional()
  @IsBoolean()
  allowContributions?: boolean;

  // Members may comment while the collection is listed.
  @IsOptional()
  @IsBoolean()
  commentsEnabled?: boolean;
}

export class CollectionCommentInput {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;
}

export class CollectionItemInput {
  @IsDefined()
  @ValidateNested()
  @Type(() => TargetInput)
  target!: TargetInput;

  @IsBoolean()
  included!: boolean;
}

// Turns a collection's read-only link on (with the token the page chose)
// or off (null).
export class ShareInput {
  @IsOptional()
  @IsUUID(4)
  token!: string | null;
}

// Email reminder days: before the due date (0 is the day itself), at most 5,
// and after it, at most 3 (the owner's rule), up to 90 days either way.
class ReminderDays {
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(90, { each: true })
  before!: number[];

  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(90, { each: true })
  after!: number[];
}

export class ReminderDefaultsInput extends ReminderDays {
  @IsBoolean()
  enabled!: boolean;
}

export const REMINDER_MODES = ['default', 'off', 'custom'] as const;

// One reminder's emails: the person's defaults, none, or these days.
export class ReminderSettingInput extends ReminderDays {
  @IsIn(REMINDER_MODES)
  mode!: (typeof REMINDER_MODES)[number];
}

// Text a person pasted to fill in the add form.
export class DraftInput {
  @IsIn(DRAFT_KINDS)
  kind!: DraftKind;

  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(12000)
  text!: string;
}
