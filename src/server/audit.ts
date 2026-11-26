import { auditLog } from './db/schema';
import type { Db, Tx } from './db/client';

export type AuditEntry = {
  /** 'admin', 'system', or 'public' (no user accounts exist). */
  actor: 'admin' | 'system' | 'public';
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: Record<string, unknown>;
};

/** Append one audit record (admin logins, settings, exports, deletions, emails). Never personal data. */
export async function audit(q: Db | Tx, e: AuditEntry): Promise<void> {
  await q.insert(auditLog).values({
    actor: e.actor,
    action: e.action,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    detail: e.detail ?? {},
  });
}
