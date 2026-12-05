import { HttpStatus, Injectable } from '@nestjs/common';
import type { FeedbackTopic } from '@alarina/shared';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';

const DAILY_LIMIT = 5;

/** Pilot feedback (ADR 0020): a topic and a 1–5 rating, nothing typed, aggregated in analytics. */
@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(userId: string, topic: FeedbackTopic, rating: number): Promise<void> {
    const today = await this.prisma.feedback.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - 86_400_000) } },
    });
    if (today >= DAILY_LIMIT) {
      throw new AppError(
        HttpStatus.TOO_MANY_REQUESTS,
        'FEEDBACK_LIMIT',
        'Thank you — that’s plenty for today.',
      );
    }
    await this.prisma.feedback.create({ data: { userId, topic, rating } });
  }
}
