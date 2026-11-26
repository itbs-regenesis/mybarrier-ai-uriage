import { describe, expect, it } from 'vitest';
import { profileFromScore, scoreMeterPercent, scoreQuestionnaire } from '@/domain/scoring';
import { recommend } from '@/domain/recommendation';
import { prototypeCalculate, prototypeRecoKeys } from './prototype-port';

function* allAnswerSets(): Generator<number[]> {
  for (let n = 0; n < 4 ** 6; n++) {
    const a: number[] = [];
    let x = n;
    for (let i = 0; i < 6; i++) {
      a.push(x % 4);
      x = Math.floor(x / 4);
    }
    yield a;
  }
}

describe('scoreQuestionnaire', () => {
  it.each([
    [0, 'stable'],
    [4, 'stable'],
    [5, 'stressed'],
    [9, 'stressed'],
    [10, 'fragile'],
    [15, 'fragile'],
  ])('score %i gives %s (threshold boundaries)', (score, profile) => {
    expect(profileFromScore(score)).toBe(profile);
  });

  it('sums the five scored questions and reads the concern from question six', () => {
    expect(scoreQuestionnaire([3, 3, 3, 3, 3, 2])).toEqual({
      total: 15,
      questionnaireProfile: 'fragile',
      concern: 'darkspot',
    });
    expect(scoreQuestionnaire([1, 1, 1, 1, 0, 0])).toEqual({
      total: 4,
      questionnaireProfile: 'stable',
      concern: 'barrier',
    });
    expect(scoreQuestionnaire([1, 1, 1, 1, 1, 3])).toEqual({
      total: 5,
      questionnaireProfile: 'stressed',
      concern: 'dry',
    });
    expect(scoreQuestionnaire([2, 2, 2, 2, 1, 1]).questionnaireProfile).toBe('stressed');
    expect(scoreQuestionnaire([2, 2, 2, 2, 2, 1]).questionnaireProfile).toBe('fragile');
  });

  it('rejects incomplete or invalid answer sets', () => {
    expect(() => scoreQuestionnaire([0, 0, 0, 0, 0])).toThrow();
    expect(() => scoreQuestionnaire([0, 0, 0, 0, 0, 4])).toThrow();
    expect(() => scoreQuestionnaire([0, 0, 0, 0, -1, 0])).toThrow();
    expect(() => scoreQuestionnaire([0, 0, 0, 0, 0.5, 0])).toThrow();
  });

  it('matches the prototype for every one of the 4096 answer combinations', () => {
    let count = 0;
    for (const a of allAnswerSets()) {
      const mine = scoreQuestionnaire(a);
      const proto = prototypeCalculate(a);
      expect(mine.total).toBe(proto.score);
      expect(mine.questionnaireProfile).toBe(proto.level);
      expect(mine.concern).toBe(proto.concern);
      count++;
    }
    expect(count).toBe(4096);
  });

  it('keeps the prototype score meter formula', () => {
    expect(scoreMeterPercent(0)).toBe(15);
    expect(scoreMeterPercent(15)).toBe(100);
    expect(scoreMeterPercent(6)).toBe(40);
  });
});

describe('recommend equals the prototype renderReco mapping', () => {
  it('for every answer combination and every photo finding', () => {
    const findingsList = [null, 'none', 'unclear', 'flakes', 'redness'] as const;
    let compared = 0;
    for (const a of allAnswerSets()) {
      const proto = prototypeCalculate(a);
      const mine = scoreQuestionnaire(a);
      for (const f of findingsList) {
        const r = recommend(mine.questionnaireProfile, mine.concern, {
          q2Score: a[1]!,
          q3Score: a[2]!,
          photoFinding: f,
        });
        const expected = prototypeRecoKeys(
          { result: proto.level, concern: proto.concern, answers: a },
          f ?? '',
        );
        expect(r.keys).toEqual(expected);
        compared++;
      }
    }
    expect(compared).toBe(4096 * 5);
  });

  it('labels the photo override variant and keeps the base variant for audit', () => {
    const r = recommend('stressed', 'dry', { q2Score: 0, q3Score: 0, photoFinding: 'flakes' });
    expect(r).toEqual({ keys: ['xemose'], variant: 'photo_override', baseVariant: 'dry' });
    const n = recommend('stressed', 'blemish', { q2Score: 0, q3Score: 1, photoFinding: 'redness' });
    expect(n.variant).toBe('blemish');
  });
});
