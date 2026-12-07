import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { HELP_TOPIC_KEYS, MAX_HELP_MESSAGE, type HelpTopic, type HelpVia } from '@alarina/shared';

export class CreateHelpRequestDto {
  @ApiProperty({ enum: HELP_TOPIC_KEYS })
  @IsIn(HELP_TOPIC_KEYS)
  topic!: HelpTopic;

  @ApiProperty({ maxLength: MAX_HELP_MESSAGE })
  @IsString()
  @MinLength(2)
  @MaxLength(MAX_HELP_MESSAGE)
  message!: string;

  @ApiPropertyOptional({ enum: ['HELP_CENTER', 'COMPANION'] })
  @IsOptional()
  @IsIn(['HELP_CENTER', 'COMPANION'])
  via?: HelpVia;
}

export class HelpReplyDto {
  @ApiProperty({ maxLength: MAX_HELP_MESSAGE })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_HELP_MESSAGE)
  message!: string;
}
