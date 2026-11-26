import { toCsv } from '@/domain/csv';
import { route } from '@/server/http/route';
import { LIMITS } from '@/server/http/rateLimit';
import { exportRows, OutcomeFilterSchema } from '@/server/services/admin';
import { audit } from '@/server/audit';
import { db } from '@/server/db/client';

/** CSV with BOM for Excel; every export is audited. */
export const GET = route(
  { access: ['admin'], query: OutcomeFilterSchema, limit: LIMITS.exportPerUser },
  async ({ query, user }) => {
    const rows = await exportRows(query);
    await audit(db(), {
      actorId: user.id,
      action: 'export.csv',
      detail: { rows: rows.length, filter: { ...query, page: undefined } },
    });
    const name = `URIAGE_Skin_Barrier_Outcomes_${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(toCsv(rows), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    });
  },
);
