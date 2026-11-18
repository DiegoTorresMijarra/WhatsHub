/**
 * ÚNICO sitio donde se configuran los pesos de la puntuación.
 */
export const SCORING = {
  seats: {
    /** Puntos de partida; se restan las diferencias absolutas por partido. */
    base: 1000,
    /** Bonus fijo por cada partido (incluido "Otros") acertado exacto. */
    exactBonusPerParty: 50,
  },
  pact: {
    /** Puntos totales del pactómetro. */
    points: 1000,
    /** Fracción de puntos si acierta el Plan A. */
    planAFactor: 1,
    /** Fracción de puntos si solo acierta el Plan B. */
    planBFactor: 0.5,
  },
} as const;

export const TOTAL_SEATS = 350;

/** 20:00 hora peninsular (CET, UTC+1) del 29-N de 2026. */
export const DEFAULT_CLOSES_AT = '2026-11-29T19:00:00Z';
