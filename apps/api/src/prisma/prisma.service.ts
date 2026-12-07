import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // Prisma's defaults (2s to get a connection, 5s per transaction) fail requests with a 500 on a
    // briefly busy server. Most transactions take milliseconds; these are only ceilings.
    super({ transactionOptions: { maxWait: 5_000, timeout: 15_000 } });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** Client usable both standalone and inside `prisma.$transaction(async (tx) => …)`. */
export type Db = Prisma.TransactionClient;
