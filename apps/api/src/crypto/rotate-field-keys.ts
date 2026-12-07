import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { CryptoService } from './crypto.service';

export interface RotationResult {
  columns: number;
  reEncrypted: number;
  failed: number;
}

interface Column {
  table: string;
  column: string;
  keys: string[];
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/**
 * Every encrypted column in the schema: the String fields whose name ends in "Encrypted". Read
 * from Prisma's model metadata, so a column added later is never missed.
 */
export function encryptedColumns(): Column[] {
  const out: Column[] = [];
  for (const model of Prisma.dmmf.datamodel.models) {
    const pk = model.primaryKey?.fields ?? model.fields.filter((f) => f.isId).map((f) => f.name);
    const dbName = (field: string) => model.fields.find((f) => f.name === field)?.dbName ?? field;
    for (const f of model.fields) {
      if (f.kind !== 'scalar' || f.type !== 'String' || f.isList || !f.name.endsWith('Encrypted')) continue;
      out.push({ table: model.dbName ?? model.name, column: f.dbName ?? f.name, keys: pk.map(dbName) });
    }
  }
  return out;
}

/**
 * Re-encrypts every value not yet under the current field key (ADR 0050), in batches. Each row is
 * updated only if it still holds the value read, so a value changed meanwhile is left alone and
 * picked up by the next run. Safe to run again; once it reports 0, old keys can be retired.
 */
export async function rotateFieldKeys(prisma: PrismaService, crypto: CryptoService, batch = 200): Promise<RotationResult> {
  const prefix = crypto.currentKeyPrefix();
  const columns = encryptedColumns();
  let reEncrypted = 0;
  let failed = 0;
  for (const c of columns) {
    const keyList = c.keys.map(ident).join(', ');
    const skip = new Set<string>();
    for (;;) {
      const rows = await prisma.$queryRawUnsafe<Record<string, string>[]>(
        `SELECT ${keyList}, ${ident(c.column)} AS value FROM ${ident(c.table)}
         WHERE ${ident(c.column)} IS NOT NULL AND left(${ident(c.column)}, $1::int) <> $2
         ORDER BY ${keyList} LIMIT $3::int OFFSET $4::int`,
        prefix.length,
        prefix,
        batch,
        skip.size,
      );
      if (!rows.length) break;
      for (const row of rows) {
        const where = c.keys.map((k, i) => `${ident(k)}::text = $${i + 3}`).join(' AND ');
        try {
          const fresh = crypto.encrypt(crypto.decrypt(row.value!));
          const n = await prisma.$executeRawUnsafe(
            `UPDATE ${ident(c.table)} SET ${ident(c.column)} = $1 WHERE ${ident(c.column)} = $2 AND ${where}`,
            fresh,
            row.value,
            ...c.keys.map((k) => String(row[k])),
          );
          if (n) reEncrypted++;
          else skip.add(c.keys.map((k) => String(row[k])).join('|'));
        } catch {
          failed++;
          skip.add(c.keys.map((k) => String(row[k])).join('|'));
        }
      }
    }
  }
  return { columns: columns.length, reEncrypted, failed };
}
