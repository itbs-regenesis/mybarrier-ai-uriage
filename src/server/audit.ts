import { auditLog } from './db/schema';
import type { Db, Tx } from './db/client';

export type AuditEntry = {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: Record<string, unknown>;
};

/** Append one audit record (logins, admin changes, exports, deletions, settings). Never personal data. */
export async function audit(q: Db | Tx, e: AuditEntry): Promise<void> {
  await q.insert(auditLog).values({
    actorId: e.actorId,
    action: e.action,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    detail: e.detail ?? {},
  });
}
