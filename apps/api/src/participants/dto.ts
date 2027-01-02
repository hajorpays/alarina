import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { MAX_PROMPTS, WORK_STATUS_KEYS, WORK_TITLE_MAX, type WorkStatus, PROFILE_PROMPT_KEYS, PROMPT_ANSWER_MAX, RELATIONSHIP_STATUS_KEYS, type ProfilePromptKey, type RelationshipStatus } from '@alarina/shared';
import {
  ArrayMaxSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  MinLength,
} from 'class-validator';
import {
  DEAL_BREAKERS,
  DISCLOSURE_LEVELS,
  DRINKING,
  FAITH_IMPORTANCE,
  FAITHS,
  GENOTYPES,
  FAMILY_INVOLVEMENT,
  GENDERS,
  INTERCULTURAL,
  INTERESTS,
  CITY_KEYS,
  STATE_KEYS,
  MARRIAGE_TIMELINES,
  MAX_AGE,
  MAX_INTERESTS,
  MIN_AGE,
  RELATIONSHIP_INTENTIONS,
  RELOCATION,
  SMOKING,
  TRUST_PERMISSIONS,
  WANTS_CHILDREN,
  type DealBreaker,
  type DisclosureLevel,
  type Drinking,
  type Faith,
  type Genotype,
  type FaithImportance,
  type FamilyInvolvement,
  type Gender,
  type Intercultural,
  type Interest,
  type City,
  type NigerianState,
  type MarriageTimeline,
  type RelationshipIntention,
  type Relocation,
  type Smoking,
  type TrustPermission,
  type WantsChildren,
} from '@alarina/shared';

const keys = (o: object) => Object.keys(o);

/** Two separate, unbundled confirmations — both are needed to take part in matchmaking. */
export class RelationshipStatusDto {
  @ApiProperty({ enum: RELATIONSHIP_STATUS_KEYS })
  @IsIn(RELATIONSHIP_STATUS_KEYS)
  status: RelationshipStatus;
}

export class StartParticipationDto {
  @ApiPropertyOptional({ enum: RELATIONSHIP_STATUS_KEYS, description: 'Your relationship status, if not given yet. Only SINGLE can join (ADR 0048).' })
  @IsOptional()
  @IsIn(RELATIONSHIP_STATUS_KEYS)
  relationshipStatus?: RelationshipStatus;

  @ApiProperty({ description: 'Consent to take part in private matchmaking' })
  @Equals(true, { message: 'Please confirm you want to take part in matchmaking' })
  consentParticipation: boolean;

  @ApiProperty({ description: 'Consent to processing of the preferences you give us' })
  @Equals(true, { message: 'Please agree to us using your answers to suggest introductions' })
  consentPreferenceProcessing: boolean;
}

export class UpdateBasicsDto {
  @ApiPropertyOptional({ example: '1994-05-21' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dateOfBirth must be YYYY-MM-DD' })
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: STATE_KEYS, description: '36 states + FCT' })
  @IsOptional()
  @IsIn(STATE_KEYS)
  state?: NigerianState;

  @ApiPropertyOptional({
    enum: CITY_KEYS,
    nullable: true,
    description: 'Optional broad city/area; implies its state. null = elsewhere in the state.',
  })
  @IsOptional()
  @IsIn(CITY_KEYS)
  area?: City | null;

  @ApiPropertyOptional({ enum: keys(GENDERS), description: 'Only when pairings are configured' })
  @IsOptional()
  @IsIn(keys(GENDERS))
  gender?: Gender;

  @ApiPropertyOptional({ enum: keys(GENDERS) })
  @IsOptional()
  @IsIn(keys(GENDERS))
  seekingGender?: Gender;

  @ApiPropertyOptional({ maxLength: 300, nullable: true, description: 'Short "about me" (ADR 0031)' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  bio?: string | null;

  @ApiPropertyOptional({ enum: WORK_STATUS_KEYS, nullable: true, description: 'What you do (ADR 0084). null clears it.' })
  @IsOptional()
  @IsIn(WORK_STATUS_KEYS)
  workStatus?: WorkStatus | null;

  @ApiPropertyOptional({ maxLength: WORK_TITLE_MAX, nullable: true, description: 'Your role, business or course; sent with workStatus.' })
  @IsOptional()
  @IsString()
  @MaxLength(WORK_TITLE_MAX)
  workTitle?: string | null;
}

export class SetIntentionDto {
  @ApiProperty({ enum: RELATIONSHIP_INTENTIONS })
  @IsIn(RELATIONSHIP_INTENTIONS)
  intention: RelationshipIntention;

  @ApiPropertyOptional({ description: 'Meaningful for SERIOUS_RELATIONSHIP' })
  @IsOptional()
  @IsBoolean()
  openToMarriage?: boolean;

  @ApiPropertyOptional({ description: 'Meaningful for OPEN_TO_EXPLORING' })
  @IsOptional()
  @IsBoolean()
  openToSerious?: boolean;

  @ApiPropertyOptional({ enum: keys(MARRIAGE_TIMELINES) })
  @IsOptional()
  @IsIn(keys(MARRIAGE_TIMELINES))
  marriageTimeline?: MarriageTimeline;

  @ApiProperty({ description: 'Personal confirmation of being available to meet someone now' })
  @IsBoolean()
  availableToMeet: boolean;
}

/** Partial update: only the fields sent are changed. `null` clears an optional answer. */
export class UpdatePreferencesDto {
  @ApiPropertyOptional({ minimum: MIN_AGE, maximum: MAX_AGE })
  @IsOptional()
  @IsInt()
  @Min(MIN_AGE)
  @Max(MAX_AGE)
  ageMin?: number;

  @ApiPropertyOptional({ minimum: MIN_AGE, maximum: MAX_AGE })
  @IsOptional()
  @IsInt()
  @Min(MIN_AGE)
  @Max(MAX_AGE)
  ageMax?: number;

  @ApiPropertyOptional({
    enum: STATE_KEYS,
    isArray: true,
    description: 'Empty = anywhere in Nigeria',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(STATE_KEYS, { each: true })
  partnerStates?: NigerianState[];

  @ApiPropertyOptional({
    enum: CITY_KEYS,
    isArray: true,
    description: 'Optional; each city narrows only its own state',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(CITY_KEYS, { each: true })
  partnerAreas?: City[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsBoolean()
  hasChildren?: boolean | null;

  @ApiPropertyOptional({ enum: keys(WANTS_CHILDREN), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(WANTS_CHILDREN))
  wantsChildren?: WantsChildren | null;

  @ApiPropertyOptional({ enum: keys(SMOKING), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(SMOKING))
  smoking?: Smoking | null;

  @ApiPropertyOptional({ enum: keys(DRINKING), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(DRINKING))
  drinking?: Drinking | null;

  @ApiPropertyOptional({ enum: keys(RELOCATION), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(RELOCATION))
  relocation?: Relocation | null;

  @ApiPropertyOptional({ enum: keys(FAMILY_INVOLVEMENT), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(FAMILY_INVOLVEMENT))
  familyInvolvement?: FamilyInvolvement | null;

  @ApiPropertyOptional({ enum: keys(INTERCULTURAL), nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(keys(INTERCULTURAL))
  intercultural?: Intercultural | null;

  @ApiPropertyOptional({ enum: keys(DEAL_BREAKERS), isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(keys(DEAL_BREAKERS), { each: true })
  dealBreakers?: DealBreaker[];

  @ApiPropertyOptional({ enum: keys(INTERESTS), isArray: true, maxItems: MAX_INTERESTS })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_INTERESTS)
  @IsIn(keys(INTERESTS), { each: true })
  interests?: Interest[];
}

export class SetFaithDto {
  @ApiProperty({ enum: keys(FAITHS) })
  @IsIn(keys(FAITHS))
  faith: Faith;

  @ApiProperty({ enum: keys(FAITH_IMPORTANCE) })
  @IsIn(keys(FAITH_IMPORTANCE))
  importance: FaithImportance;

  @ApiProperty({ description: 'Explicit consent to store and use this sensitive answer' })
  @Equals(true, { message: 'Please confirm you agree to us using your faith for matching' })
  consent: boolean;
}

/** Genotype with its own consent (ADR 0038). */
export class PromptAnswerDto {
  @ApiProperty({ enum: PROFILE_PROMPT_KEYS })
  @IsIn(PROFILE_PROMPT_KEYS)
  prompt!: ProfilePromptKey;

  @ApiProperty({ maxLength: PROMPT_ANSWER_MAX })
  @IsString()
  @MinLength(2)
  @MaxLength(PROMPT_ANSWER_MAX)
  answer!: string;
}

/** Your prompt answers, in order; replaces them all (ADR 0046). */
export class SetPromptsDto {
  @ApiProperty({ type: [PromptAnswerDto], maxItems: MAX_PROMPTS })
  @IsArray()
  @ArrayMaxSize(MAX_PROMPTS)
  @ValidateNested({ each: true })
  @Type(() => PromptAnswerDto)
  prompts!: PromptAnswerDto[];
}

export class SetGenotypeDto {
  @ApiProperty({ enum: keys(GENOTYPES) })
  @IsIn(keys(GENOTYPES))
  genotype: Genotype;

  @ApiProperty({ description: 'Explicit consent to store and use this health answer for matching only' })
  @Equals(true, { message: 'Please confirm you agree to us using your genotype for matching' })
  consent: boolean;
}

export class UpdateDisclosureDto {
  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  AGE?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  AREA?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  INTERESTS?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  LIFESTYLE?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  FAITH?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  RECOMMENDATIONS?: DisclosureLevel;

  @ApiPropertyOptional({ enum: DISCLOSURE_LEVELS })
  @IsOptional()
  @IsIn(DISCLOSURE_LEVELS)
  PHOTO?: DisclosureLevel;
}

export const POOL_ACTIONS = ['OPT_IN', 'PAUSE', 'RESUME', 'OPT_OUT'] as const;
export type PoolAction = (typeof POOL_ACTIONS)[number];

export class PoolActionDto {
  @ApiProperty({ enum: POOL_ACTIONS })
  @IsIn(POOL_ACTIONS)
  action: PoolAction;

  @ApiPropertyOptional({ description: 'For PAUSE: number of days (default 30)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  pauseDays?: number;
}

export class TrustPermissionDto {
  @ApiProperty({ enum: keys(TRUST_PERMISSIONS) })
  @IsIn(keys(TRUST_PERMISSIONS))
  permission: TrustPermission;
}

export class AddInviterDto extends TrustPermissionDto {
  @ApiProperty({ description: 'An invitation you accepted; its sender is added.' })
  @Matches(/^[0-9a-f-]{36}$/i, { message: 'invitationId must be a UUID' })
  invitationId: string;
}

export class TrustTokenDto {
  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid link' })
  token: string;
}

export class DiscoverPhotoDto {
  @ApiProperty({ description: 'Show this photo in Discover.' })
  @IsBoolean()
  on!: boolean;
}
