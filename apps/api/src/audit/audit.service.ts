import { Injectable } from '@nestjs/common';
import type { AuditActorType, Prisma } from '@prisma/client';
import { PrismaService, type Db } from '../prisma/prisma.service';

export interface AuditEntry {
  actorType: AuditActorType;
  actorUserId?: string | null;
  /** Dotted verb, e.g. `auth.sign_in`, `admin.role_granted`. */
  action: string;
  targetType?: string;
  targetId?: string;
  /** Minimal, non-sensitive context. Never OTPs, tokens, phone numbers or message content. */
  metadata?: Prisma.InputJsonObject;
  requestId?: string;
}

/** Append-only audit log writer. There is intentionally no update or delete API. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    await db.auditLog.create({
      data: {
        actorType: entry.actorType,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        metadata: entry.metadata,
        requestId: entry.requestId,
      },
    });
  }
}
