import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import {
  ADMIN_ACCOUNT_STATUSES,
  ADMIN_CIRCLE_STATES,
  ADMIN_PAGE_MAX,
  ADMIN_PASS_STATES,
  ADMIN_RESTORE_REASONS,
  ADMIN_SUSPEND_NOTE_MAX,
  ADMIN_SUSPEND_REASONS,
  MEMBER_ROLES,
  ADMIN_ROLES,
  type AdminAccountStatus,
  type AdminCircleState,
  type AdminPassState,
  type AdminRestoreReason,
  type AdminSuspendReason,
  type Role,
} from '@alarina/shared';

const ALL_ROLES = [...MEMBER_ROLES, ...ADMIN_ROLES] as Role[];

/** Cursor pagination shared by every admin list. The cursor is the last row's id. */
export class PageQueryDto {
  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ default: 50, maximum: ADMIN_PAGE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ADMIN_PAGE_MAX)
  limit?: number;
}

export class MemberSearchQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'A whole email address, or the first 8+ characters of an account id. Never a name.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  q?: string;

  @ApiPropertyOptional({ enum: ADMIN_ACCOUNT_STATUSES })
  @IsOptional()
  @IsIn(ADMIN_ACCOUNT_STATUSES as AdminAccountStatus[])
  status?: AdminAccountStatus;

  @ApiPropertyOptional({ enum: ALL_ROLES })
  @IsOptional()
  @IsIn(ALL_ROLES)
  role?: Role;
}

export class MemberListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_ACCOUNT_STATUSES })
  @IsOptional()
  @IsIn(ADMIN_ACCOUNT_STATUSES as AdminAccountStatus[])
  status?: AdminAccountStatus;

  @ApiPropertyOptional({ format: 'date-time', description: 'Only people who signed up from this moment: no guests or set-up profiles, as Analytics counts sign-ups.' })
  @IsOptional()
  @IsISO8601({ strict: true })
  signedUpFrom?: string;
}

export class SuspendDto {
  @ApiProperty({ enum: ADMIN_SUSPEND_REASONS })
  @IsIn(ADMIN_SUSPEND_REASONS as readonly string[] as string[])
  reasonCode!: AdminSuspendReason;

  @ApiPropertyOptional({ maxLength: ADMIN_SUSPEND_NOTE_MAX, description: 'Internal only; encrypted, never in audit logs.' })
  @IsOptional()
  @IsString()
  @MaxLength(ADMIN_SUSPEND_NOTE_MAX)
  note?: string;
}

export class RestoreDto {
  @ApiPropertyOptional({ enum: ADMIN_RESTORE_REASONS, default: 'APPEAL_UPHELD' })
  @IsOptional()
  @IsIn(ADMIN_RESTORE_REASONS as readonly string[] as string[])
  reasonCode?: AdminRestoreReason;
}

export class CircleListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_CIRCLE_STATES })
  @IsOptional()
  @IsIn(ADMIN_CIRCLE_STATES as AdminCircleState[])
  state?: AdminCircleState;
}

export class PassListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_PASS_STATES })
  @IsOptional()
  @IsIn(ADMIN_PASS_STATES as AdminPassState[])
  state?: AdminPassState;
}
