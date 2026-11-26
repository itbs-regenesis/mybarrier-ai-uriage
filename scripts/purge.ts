import { sql as dsql } from 'drizzle-orm';
import { flag, scriptDb } from './lib/db';

/**
 * Retention purge (prompt 10.4). Dry run by default; --apply deletes. The owner runs it, for example
 * monthly from cron:  npm run purge -- --apply
 *   1. Consultations started before now minus RETENTION_MONTHS (default 24) are deleted with their
 *      answers, analyses, results, and outcomes (cascade). With PURGE_KEEP_AGGREGATES=true, anonymised
 *      monthly counts are written to consultation_aggregates first.
 *   2. Consent evidence rows are kept CONSENT_EVIDENCE_EXTRA_MONTHS (default 12) longer than the data
 *      they cover, then deleted (pending Legal confirmation, docs/PRIVACY.md).
 *   3. Expired sessions are removed.
 * Runs as the migrator role because the app role cannot delete consent evidence.
 */
async function main() {
  const apply = flag('apply');
  const months = Number(process.env.RETENTION_MONTHS ?? 24);
  const extra = Number(process.env.CONSENT_EVIDENCE_EXTRA_MONTHS ?? 12);
  const keepAggregates = ['true', '1'].includes(process.env.PURGE_KEEP_AGGREGATES ?? '');
  if (!Number.isInteger(months) || months < 1) throw new Error('RETENTION_MONTHS must be a positive integer');
  const { sql, db } = scriptDb('migrator');
  try {
    const report = await db.transaction(async (tx) => {
      const cutoff = dsql`now() - make_interval(months => ${months})`;
      const consentCutoff = dsql`now() - make_interval(months => ${months + extra})`;
      const [due] = await tx.execute<{ n: number }>(
        dsql`select count(*)::int as n from consultations where started_at < ${cutoff}`,
      );
      const [consentDue] = await tx.execute<{ n: number }>(
        dsql`select count(*)::int as n from consent_records where given_at < ${consentCutoff}`,
      );
      if (apply) {
        if (keepAggregates) {
          await tx.execute(dsql`
            insert into consultation_aggregates (month, store_name, final_profile, concern, basis, consultations, purchases, basket_idr_sum)
            select date_trunc('month', c.started_at at time zone 'Asia/Jakarta')::date, coalesce(o.store_name, ''), r.final_profile, r.concern, r.basis,
                   count(*), count(*) filter (where o.purchase), coalesce(sum(o.basket_idr) filter (where o.purchase), 0)
            from consultations c join results r on r.consultation_id = c.id left join outcomes o on o.consultation_id = c.id
            where c.started_at < ${cutoff}
            group by 1, 2, 3, 4, 5
            on conflict (month, store_name, final_profile, concern, basis) do update set
              consultations = consultation_aggregates.consultations + excluded.consultations,
              purchases = consultation_aggregates.purchases + excluded.purchases,
              basket_idr_sum = consultation_aggregates.basket_idr_sum + excluded.basket_idr_sum`);
        }
        await tx.execute(dsql`update consent_records set withdrawn_at = coalesce(withdrawn_at, now())
          where consultation_id in (select id from consultations where started_at < ${cutoff})`);
        await tx.execute(dsql`delete from consultations where started_at < ${cutoff}`);
        await tx.execute(dsql`delete from consent_records where given_at < ${consentCutoff}`);
        await tx.execute(dsql`delete from sessions where expires_at < now()`);
        await tx.execute(
          dsql`insert into audit_log (actor, action, detail) values ('system', 'data.purge', ${JSON.stringify({ consultations: due?.n ?? 0, consentRecords: consentDue?.n ?? 0, months })}::jsonb)`,
        );
      }
      return { consultations: due?.n ?? 0, consentRecords: consentDue?.n ?? 0 };
    });
    console.log(
      JSON.stringify({
        event: 'data.purge',
        mode: apply ? 'apply' : 'dry-run',
        retentionMonths: months,
        keepAggregates,
        ...report,
      }),
    );
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({ event: 'data.purge', status: 'failed', message: String(err?.message ?? err) }),
  );
  process.exit(1);
});
