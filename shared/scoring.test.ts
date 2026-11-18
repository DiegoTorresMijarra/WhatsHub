import { describe, expect, it } from 'vitest';
import { rank, scorePact, scoreSeats } from './scoring';
import { validatePrediction, validateSeats } from './validation';
import type { Party, Plan, Prediction } from './types';

const party = (id: string, isOther = false): Party =>
  ({ id, shortName: id, name: id, candidate: null, cisPct: 1, isOther });
const parties = [party('A'), party('B'), party('C'), party('O', true)];
const gov = (c: string, s: string[]): Plan => ({ kind: 'government', candidate: c, supporters: s });
const pred = (a: Plan, b: Plan): Prediction => ({ seats: { A: 150, B: 100, C: 80, O: 20 }, planA: a, planB: b });

describe('escaños', () => {
  it('exacto: 1000 + bonus por cada partido', () => {
    const s = { A: 150, B: 100, C: 80, O: 20 };
    expect(scoreSeats(s, s)).toBe(1000 + 4 * 50);
  });
  it('resta diferencias absolutas y premia exactos', () => {
    // dif: A 10, B 10 => 20; exactos: C, O
    expect(scoreSeats({ A: 150, B: 100, C: 80, O: 20 }, { A: 160, B: 90, C: 80, O: 20 })).toBe(980 + 100);
  });
  it('peor caso válido (700 de diferencia) deja 300 + exactos', () => {
    expect(scoreSeats({ A: 350, B: 0, C: 0, O: 0 }, { A: 0, B: 350, C: 0, O: 0 })).toBe(300 + 2 * 50);
  });
  it('nunca baja de 0', () => {
    expect(scoreSeats({ A: 2000, B: 0 }, { A: 0, B: 0 })).toBe(0 + 1 * 50);
  });
});

describe('pactómetro', () => {
  const real = gov('A', ['A', 'B']);
  it('A acierta: 100%', () => expect(scorePact(pred(gov('A', ['B']), { kind: 'repeat' }), real)).toBe(1000));
  it('solo B acierta: 50%', () => expect(scorePact(pred({ kind: 'repeat' }, gov('A', ['B'])), real)).toBe(500));
  it('conjunto distinto no acierta', () => expect(scorePact(pred(gov('A', ['B', 'C']), gov('B', ['A'])), real)).toBe(0));
  it('repetición vs repetición', () => expect(scorePact(pred({ kind: 'repeat' }, gov('A', ['B'])), { kind: 'repeat' })).toBe(1000));
  it('sin resultado real: 0', () => expect(scorePact(pred(gov('A', ['B']), { kind: 'repeat' }), null)).toBe(0));
});

describe('validación', () => {
  it('suma 350', () => {
    expect(validateSeats({ A: 150, B: 100, C: 80, O: 20 }, parties)).toEqual([]);
    expect(validateSeats({ A: 150, B: 100, C: 80, O: 19 }, parties)[0]).toMatch(/350/);
  });
  it('A y B idénticos (el candidato cuenta como apoyo)', () => {
    expect(validatePrediction(pred(gov('A', ['B']), gov('A', ['A', 'B'])), parties)).toContain('Plan A y Plan B no pueden ser idénticos');
  });
  it('A y B compatibles (un bloque contiene al otro) no vale', () => {
    expect(validatePrediction(pred(gov('A', ['B']), gov('A', ['B', 'C'])), parties)[0]).toMatch(/compatibles/);
    expect(validatePrediction(pred(gov('B', ['A', 'C']), gov('A', ['B'])), parties)[0]).toMatch(/compatibles/);
  });
  it('A y B solapados pero sin contenerse sí vale', () => {
    expect(validatePrediction(pred(gov('A', ['B']), gov('A', ['C'])), parties)).toEqual([]);
    expect(validatePrediction(pred(gov('A', ['B']), { kind: 'repeat' }), parties)).toEqual([]);
  });
  it('"Otros" no puede ser candidato ni apoyo', () => {
    expect(validatePrediction(pred(gov('O', []), { kind: 'repeat' }), parties).length).toBeGreaterThan(0);
  });
});

describe('ranking', () => {
  it('empates comparten posición', () => {
    expect(rank([{ total: 5 }, { total: 9 }, { total: 5 }, { total: 1 }]).map((r) => r.position)).toEqual([1, 2, 2, 4]);
  });
});
