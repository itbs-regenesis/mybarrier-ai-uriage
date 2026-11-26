/**
 * Verbatim port of the prototype's business logic (URIAGE_Skin_Barrier_Check_Standalone.html,
 * calculateResult() and renderReco()), kept deliberately close to the original code so the new
 * domain functions can be compared against it. Do not "improve" this file.
 */
const questions = [
  {
    opts: [
      ['Never / rarely', 0],
      ['Sometimes', 1],
      ['Often', 2],
      ['Almost every time', 3],
    ],
  },
  {
    opts: [
      ['Rarely', 0],
      ['Occasionally', 1],
      ['Often', 2],
      ['Very easily', 3],
    ],
  },
  {
    opts: [
      ['No', 0],
      ['Sometimes', 1],
      ['Often', 2],
      ['Very often', 3],
    ],
  },
  {
    opts: [
      ['Rarely', 0],
      ['Sometimes', 1],
      ['Often', 2],
      ['Very often', 3],
    ],
  },
  {
    opts: [
      ['Not really', 0],
      ['A little', 1],
      ['Yes', 2],
      ['Very much', 3],
    ],
  },
  {
    concern: true,
    opts: [
      ['Barrier / sensitivity', 'barrier'],
      ['Blemishes / acne-prone', 'blemish'],
      ['Dark spots / uneven tone', 'darkspot'],
      ['Dryness / very dry skin', 'dry'],
    ],
  },
] as const;

export function prototypeCalculate(answers: number[]): { score: number; concern: string; level: string } {
  let score = 0;
  for (let i = 0; i < 5; i++) score += questions[i]!.opts[answers[i]!]![1] as number;
  const concern = questions[5].opts[answers[5]!]![1] as string;
  const level = score <= 4 ? 'stable' : score <= 9 ? 'stressed' : 'fragile';
  return { score, concern, level };
}

export function prototypeRecoKeys(
  state: { result: string; concern: string; answers: number[] },
  photoFinding: string,
): string[] {
  let keys: string[] = [];
  if (state.concern === 'blemish')
    keys = ['hyseacClean', 'hyseac3', state.result === 'fragile' ? 'bariederm' : 'serum'];
  else if (state.concern === 'darkspot')
    keys = ['depiderm', 'thermal', state.result === 'fragile' ? 'bariederm' : 'gel'];
  else if (state.concern === 'dry')
    keys = ['xemose', 'thermal', state.result === 'fragile' ? 'bariederm' : 'gel'];
  else if (state.result === 'stable') keys = ['thermal', 'gel', 'serum'];
  else if (state.result === 'stressed') keys = ['thermal', 'serum', 'gel'];
  else keys = ['thermal', 'bariederm', 'serum'];
  if (photoFinding === 'flakes' || photoFinding === 'redness') {
    const discomfort = state.answers[1]! >= 2 || state.answers[2]! >= 2;
    if (discomfort || state.concern === 'barrier' || state.concern === 'dry') {
      keys = state.concern === 'dry' && photoFinding === 'flakes' ? ['xemose'] : ['gel'];
    }
  }
  return keys;
}
