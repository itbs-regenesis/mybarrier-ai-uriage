import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client';
import { appSettings } from '../db/schema';
import { audit } from '../audit';

/**
 * Runtime settings that are safe to change from the admin page. Scoring thresholds are NOT here:
 * they are versioned in code (src/domain/config.ts) so every result stays reproducible.
 */
export const SettingsSchema = z
  .object({
    aiEnabled: z.boolean(),
    /** Optional overrides that may only tighten the env caps. */
    aiDailyCallCap: z.number().int().min(0).max(100000).nullable(),
    aiMonthlyBudgetUsd: z.number().min(0).max(100000).nullable(),
  })
  .strict();
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = { aiEnabled: true, aiDailyCallCap: null, aiMonthlyBudgetUsd: null };

export async function getSettings(): Promise<Settings> {
  const rows = await db().select().from(appSettings).where(eq(appSettings.key, 'app'));
  const parsed = SettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...((rows[0]?.value as object) ?? {}) });
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(actorId: string, patch: Partial<Settings>): Promise<Settings> {
  const next = SettingsSchema.parse({ ...(await getSettings()), ...patch });
  await db().transaction(async (tx) => {
    await tx
      .insert(appSettings)
      .values({ key: 'app', value: next, updatedBy: actorId })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: next, updatedBy: actorId, updatedAt: new Date() },
      });
    await audit(tx, {
      actorId,
      action: 'settings.update',
      targetType: 'settings',
      targetId: 'app',
      detail: { patch },
    });
  });
  return next;
}
