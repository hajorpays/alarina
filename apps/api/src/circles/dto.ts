import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, ValidateNested, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { type VouchConfirm, PASS_OFFER_DAYS, LIKE_COMMENT_MAX, REMOVE_NOTE_MAX, REMOVE_REASONS, type RemoveReason, ENTRY_REQUIREMENTS, type EntryRequirement, CIRCLE_COVER_KEYS, JOIN_INTRO_MAX, JOIN_INTRO_MIN, STATE_KEYS, type CircleCoverKey, type CircleJoinRelation, type JoinApplication, type NigerianState } from '@alarina/shared';
import { VouchConfirmsField } from '../recommendations/vouch-confirms';

export class UpsertCircleDto {
  @ApiPropertyOptional({
    type: () => [AddMemberDto],
    description: 'Starting a circle: at least two friends, invited straight away (ADR 0036). Ignored when editing.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AddMemberDto)
  members?: AddMemberDto[];

  @ApiPropertyOptional({ enum: CIRCLE_COVER_KEYS, nullable: true, description: 'A bundled cover photo (places and things, never people).' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(CIRCLE_COVER_KEYS)
  cover?: CircleCoverKey | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true, description: "Null or empty: your name + 's Singles Circle'." })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string | null;

  @ApiPropertyOptional({ maxLength: 280, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(280)
  bio?: string | null;

  @ApiPropertyOptional({ description: 'Show this circle in the recommender directory.' })
  @IsOptional()
  @IsBoolean()
  listed?: boolean;

  @ApiPropertyOptional({ description: 'Members browse the circle without a pass.' })
  @IsOptional()
  @IsBoolean()
  membersBrowse?: boolean;

  @ApiPropertyOptional({ enum: ['PRIVATE', 'FRIENDS', 'PUBLIC'] })
  @IsOptional()
  @IsIn(['PRIVATE', 'FRIENDS', 'PUBLIC'])
  visibility?: 'PRIVATE' | 'FRIENDS' | 'PUBLIC';

  @ApiPropertyOptional({ enum: ['OFF', 'AUTO', 'ASK'] })
  @IsOptional()
  @IsIn(['OFF', 'AUTO', 'ASK'])
  visitorPasses?: 'OFF' | 'AUTO' | 'ASK';

  @ApiPropertyOptional({ enum: ENTRY_REQUIREMENTS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(ENTRY_REQUIREMENTS, { each: true })
  requirements?: EntryRequirement[];

  @ApiPropertyOptional({ enum: STATE_KEYS, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(STATE_KEYS)
  state?: NigerianState | null;
}

export class DecideRequestDto {
  @ApiProperty({ enum: ['APPROVE', 'DECLINE'] })
  @IsIn(['APPROVE', 'DECLINE'])
  decision!: 'APPROVE' | 'DECLINE';

  @ApiPropertyOptional({ enum: ['KNOWN_PERSONALLY', 'THROUGH_FRIEND'] })
  @IsOptional()
  @IsIn(['KNOWN_PERSONALLY', 'THROUGH_FRIEND'])
  vouch?: 'KNOWN_PERSONALLY' | 'THROUGH_FRIEND';
}

export class AddMemberDto {
  @ApiProperty({ description: 'A friend of yours.' })
  @IsUUID()
  userId!: string;

  @ApiProperty({ enum: ['KNOWN_PERSONALLY', 'THROUGH_FRIEND'] })
  @IsIn(['KNOWN_PERSONALLY', 'THROUGH_FRIEND'])
  vouch!: 'KNOWN_PERSONALLY' | 'THROUGH_FRIEND';

  @VouchConfirmsField()
  confirms?: VouchConfirm[];
}

export class BringInDto {
  @ApiProperty({ description: 'A friend of yours.' })
  @IsUUID()
  userId!: string;
}

export class DecideVisitDto {
  @ApiProperty()
  @IsBoolean()
  approve!: boolean;
}

export class AcceptInviteDto {
  @ApiPropertyOptional({ description: 'Show me to members (default yes).' })
  @IsOptional()
  @IsBoolean()
  showInCircle?: boolean;

  @ApiPropertyOptional({ description: 'Join without the "New to the circle" entrance.' })
  @IsOptional()
  @IsBoolean()
  quietEntrance?: boolean;
}

export class RemoveMemberDto {
  @ApiProperty({ enum: Object.keys(REMOVE_REASONS) })
  @IsIn(Object.keys(REMOVE_REASONS))
  reason!: RemoveReason;

  @ApiPropertyOptional({ description: 'Required for OTHER: the reason in your words. Never shown to them.' })
  @ValidateIf((o: RemoveMemberDto) => o.reason === 'OTHER' || o.note !== undefined)
  @IsString()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(3)
  @MaxLength(REMOVE_NOTE_MAX)
  note?: string;
}

/** Offer a friend outside your circle a pass (ADR 0049). */
export class OfferPassDto {
  @ApiProperty()
  @IsUUID()
  circleId!: string;

  @ApiProperty()
  @IsUUID()
  friendId!: string;

  @ApiProperty({ enum: PASS_OFFER_DAYS })
  @IsIn(PASS_OFFER_DAYS)
  days!: number;
}

export class CreatePassLinkDto {
  @ApiProperty()
  @IsUUID()
  circleId!: string;

  @ApiProperty({ enum: PASS_OFFER_DAYS })
  @IsIn(PASS_OFFER_DAYS)
  days!: number;
}

export class RespondPassOfferDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;
}

export class MemberRefDto {
  @ApiProperty()
  @IsUUID()
  memberId!: string;
}

/** Ask to join a circle (ADR 0033). Asking shares your card with the coordinator. */
export class RequestJoinDto {
  @ApiPropertyOptional({ maxLength: JOIN_INTRO_MAX, description: 'A short hello to the coordinator, in your own words.' })
  @IsOptional()
  @IsString()
  @MaxLength(JOIN_INTRO_MAX)
  note?: string | null;

  @ApiProperty({ description: 'Share my card and photos with the coordinator so they can decide.' })
  @Equals(true)
  shareProfile!: true;

  @ApiProperty({ description: 'I am single and looking to meet someone. Singles Circles are only for singles.' })
  @Equals(true)
  single!: true;
}

export class CircleQueryDto {
  @ApiPropertyOptional({ description: 'Which of your circles (your first when left out).' })
  @IsOptional()
  @IsUUID()
  circle?: string;
}

export class JoinCircleDto implements JoinApplication {
  @ApiProperty({ enum: ['FRIEND', 'MUTUAL_FRIEND', 'NOT_MET'], description: 'How you know the recommender.' })
  @IsIn(['FRIEND', 'MUTUAL_FRIEND', 'NOT_MET'])
  relation!: CircleJoinRelation;

  @ApiPropertyOptional({ maxLength: 40, description: 'Your mutual friendâ€™s first name (MUTUAL_FRIEND only).' })
  @ValidateIf((o: JoinCircleDto) => o.relation === 'MUTUAL_FRIEND')
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  mutualFriend?: string;

  @ApiProperty({ minLength: JOIN_INTRO_MIN, maxLength: JOIN_INTRO_MAX, description: 'A short hello, in your own words.' })
  @IsString()
  @MinLength(JOIN_INTRO_MIN)
  @MaxLength(JOIN_INTRO_MAX)
  note!: string;

  @ApiProperty({ description: 'Share my card and photos with this recommender so they can decide.' })
  @Equals(true)
  shareProfile!: true;
}

export class UpdateMembershipDto {
  @ApiPropertyOptional({ description: 'Show me to members and pass holders.' })
  @IsOptional()
  @IsBoolean()
  showInCircle?: boolean;

  @ApiPropertyOptional({ description: 'Also show me to visitors on a 24-hour pass.' })
  @IsOptional()
  @IsBoolean()
  showToVisitors?: boolean;

  @ApiPropertyOptional({ description: 'I am happy to receive Spotlights in this circle.' })
  @IsOptional()
  @IsBoolean()
  spotlightOptIn?: boolean;

  @ApiPropertyOptional({ description: 'Take part in this circle’s sister circle (ADR 0061). False steps out.' })
  @IsOptional()
  @IsBoolean()
  inSisterCircles?: boolean;
}

export class ProposeSisterDto {
  @ApiProperty({ description: 'Your circle.' })
  @IsUUID()
  circleId!: string;

  @ApiProperty({ description: 'A friend’s open circle.' })
  @IsUUID()
  sisterCircleId!: string;
}

export class DirectoryQueryDto {
  @ApiPropertyOptional({ enum: STATE_KEYS })
  @IsOptional()
  @IsIn(STATE_KEYS)
  state?: NigerianState;
}

export class ActivitySettingsDto {
  @ApiProperty({ description: 'Show "Active recently" on your card, and see it on others.' })
  @IsBoolean()
  show!: boolean;
}

export class DiscoverActionDto {
  /** The circle the card came from; leave out for an open single (ADR 0034). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  circleId?: string;

  @ApiProperty({ enum: ['INTERESTED', 'NOT_NOW'] })
  @IsIn(['INTERESTED', 'NOT_NOW'])
  action!: 'INTERESTED' | 'NOT_NOW';

  /** What you liked (ADR 0046): "photo:<position>" or "prompt:<key>". Interested only. */
  @ApiPropertyOptional({ example: 'prompt:IDEAL_SUNDAY' })
  @ValidateIf((o: DiscoverActionDto) => o.action === 'INTERESTED' && o.liked !== undefined)
  @Matches(/^(photo:\d{1,2}|prompt:[A-Z_]{2,30})$/)
  liked?: string;

  /** A short comment on it. Only the person sees it. */
  @ApiPropertyOptional({ maxLength: LIKE_COMMENT_MAX })
  @ValidateIf((o: DiscoverActionDto) => o.action === 'INTERESTED' && o.comment !== undefined)
  @IsString()
  @MaxLength(LIKE_COMMENT_MAX)
  comment?: string;
}

export class RespondInterestDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;
}

/** A coordinator invites a friend into their circle by email (ADR 0037). */
export class CreateCircleEmailInviteDto {
  @ApiPropertyOptional({ description: 'Which of your circles; your first one when left out' })
  @IsOptional()
  @IsUUID()
  circleId?: string;

  @ApiProperty({ example: 'Tolu' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^\p{L}[\p{L}\p{M}' .-]{0,39}$/u, { message: 'Enter a first name (up to 40 letters)' })
  name: string;

  @ApiProperty({ example: 'tolu@example.com' })
  @IsString()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  message?: string;
}

export class ClaimCircleInviteDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token: string;
}

// â”€â”€â”€ A friend's profile, set up by the coordinator (ADR 0055) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export class SendProfileDraftDto {
  @ApiProperty({ example: 'Tolu' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^\p{L}[\p{L}\p{M}' .-]{0,39}$/u, { message: 'Enter a first name (up to 40 letters)' })
  name: string;

  @ApiProperty({ example: 'tolu@example.com' })
  @IsString()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  message?: string;
}

const SET_UP_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export class SetUpTokenDto {
  @ApiProperty()
  @Matches(SET_UP_TOKEN, { message: 'Invalid link' })
  token: string;
}

export class HideSetUpDto extends SetUpTokenDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  doNotContactAgain?: boolean;
}

export class ShowMyProfileDto extends SetUpTokenDto {
  @ApiProperty()
  @Equals(true)
  confirmAdultAndSingle: true;

  @ApiProperty({ enum: ['WOMAN', 'MAN'] })
  @IsIn(['WOMAN', 'MAN'])
  gender: 'WOMAN' | 'MAN';

  @ApiProperty({ example: '1996-04-13' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter your date of birth' })
  dateOfBirth: string;

  @ApiProperty()
  @IsIn(STATE_KEYS)
  state: NigerianState;

  @ApiProperty({ enum: ['MARRIAGE_ORIENTED', 'SERIOUS_RELATIONSHIP', 'OPEN_TO_EXPLORING'] })
  @IsIn(['MARRIAGE_ORIENTED', 'SERIOUS_RELATIONSHIP', 'OPEN_TO_EXPLORING'])
  intention: 'MARRIAGE_ORIENTED' | 'SERIOUS_RELATIONSHIP' | 'OPEN_TO_EXPLORING';

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(18)
  @Max(80)
  ageMin: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(18)
  @Max(80)
  ageMax: number;

  @ApiProperty()
  @IsBoolean()
  hasChildren: boolean;

  @ApiProperty({ enum: ['YES', 'NO', 'UNSURE'] })
  @IsIn(['YES', 'NO', 'UNSURE'])
  wantsChildren: 'YES' | 'NO' | 'UNSURE';

  @ApiProperty({ enum: ['NEVER', 'SOMETIMES', 'REGULARLY'] })
  @IsIn(['NEVER', 'SOMETIMES', 'REGULARLY'])
  smoking: 'NEVER' | 'SOMETIMES' | 'REGULARLY';

  @ApiProperty({ enum: ['NEVER', 'SOCIALLY', 'REGULARLY'] })
  @IsIn(['NEVER', 'SOCIALLY', 'REGULARLY'])
  drinking: 'NEVER' | 'SOCIALLY' | 'REGULARLY';

  @ApiProperty()
  @Equals(true)
  acceptTerms: true;
}
