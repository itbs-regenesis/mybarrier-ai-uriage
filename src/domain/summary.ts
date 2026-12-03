import type { Finding } from './findings';
import type { ResultPayload } from './result';

/**
 * Builds the "Ringkasan Analisis" paragraphs from the result, the answers, and the photo findings.
 * Deterministic and template based: the language model never writes the summary, so it can never
 * drift into diagnosis. Templates and labels are passed in (src/copy/id.ts) to keep this module pure.
 */

export type SummaryCopy = {
  summary: {
    profile: string;
    topSignals: string;
    noSignals: string;
    photoFindings: string;
    photoClear: string;
    photoRaised: string;
    photoNotUsed: string;
    focus: string;
    and: string;
  };
  questionSignals: readonly string[];
  questionnaireLevels: readonly string[];
  profileBadge: (p: ResultPayload['finalProfile']) => string;
  regionName: (r: Finding['region']) => string;
  typeName: (t: Finding['type']) => string;
  detailName: (d: Finding['details'][number]) => string;
  levelName: (s: number) => string;
  concernName: (c: ResultPayload['concern']) => string;
  focus: string;
  findingExplanation: string;
};

function fill(t: string, v: Record<string, string | number>): string {
  return t.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`));
}

function joinList(items: string[], and: string): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;
}

export function buildSummary(
  r: ResultPayload,
  answers: readonly number[],
  findings: readonly Finding[],
  c: SummaryCopy,
): string[] {
  const paragraphs: string[] = [];
  paragraphs.push(
    fill(c.summary.profile, { score: r.questionnaireScore, badge: c.profileBadge(r.questionnaireProfile) }),
  );

  const signals = answers
    .slice(0, 5)
    .map((score, i) => ({ score, i }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => `${c.questionSignals[x.i]} (${c.questionnaireLevels[x.score]?.toLowerCase()})`);
  paragraphs.push(
    signals.length
      ? fill(c.summary.topSignals, { signals: joinList(signals, c.summary.and) })
      : c.summary.noSignals,
  );

  if (!r.photo.used) {
    paragraphs.push(c.summary.photoNotUsed);
  } else {
    const flagged = findings.filter((f) => f.severity >= 1);
    if (flagged.length === 0) {
      paragraphs.push(c.summary.photoClear);
    } else {
      const top = flagged[0]!;
      const kinds = top.details.map((d) => c.detailName(d).toLowerCase());
      const what = kinds.length
        ? `${c.typeName(top.type).toLowerCase()} berupa ${joinList(kinds, c.summary.and)}`
        : c.typeName(top.type).toLowerCase();
      const topText = `${what} di ${c.regionName(top.region).toLowerCase()} (tingkat ${c.levelName(top.severity).toLowerCase()})`;
      let p = fill(c.summary.photoFindings, {
        count: new Set(flagged.map((f) => f.region)).size,
        top: topText,
      });
      if (c.findingExplanation) p += ` ${c.findingExplanation}`;
      paragraphs.push(p);
    }
    if (r.raisedByPhoto)
      paragraphs.push(fill(c.summary.photoRaised, { badge: c.profileBadge(r.finalProfile) }));
  }

  paragraphs.push(fill(c.summary.focus, { focus: c.focus, concern: c.concernName(r.concern) }));
  return paragraphs;
}
