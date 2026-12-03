import { toLeadCsv } from '@/domain/csv';
import { route } from '@/server/http/route';
import { LIMITS } from '@/server/http/rateLimit';
import { exportLeadRows, LeadFilterSchema } from '@/server/services/leads';
import { audit } from '@/server/audit';
import { db } from '@/server/db/client';

/** Customer leads as CSV (D117). Personal data: every export is audited with its size, never its content. */
export const GET = route(
  { access: 'admin', query: LeadFilterSchema, limit: LIMITS.exportPerAddress },
  async ({ query }) => {
    const rows = await exportLeadRows(query);
    await audit(db(), {
      actor: 'admin',
      action: 'export.leads',
      detail: { rows: rows.length, filter: { ...query, page: undefined } },
    });
    const name = `URIAGE_Skin_Barrier_Leads_${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(toLeadCsv(rows), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    });
  },
);
