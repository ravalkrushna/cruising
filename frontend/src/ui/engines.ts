// Written by scripts/engines.ts: every loop in the engine recordings as [pitch in Hz, start in s, length in s].
export const LOOPS = {
  "car": [
    [54.6, 0.1, 0.44919],
    [85.5, 0.79919, 0.36644],
    [115.5, 1.41562, 0.35988],
    [153.9, 2.0255, 0.36922],
    [202.8, 2.64472, 0.36569]
  ],
  "bike": [
    [75.2, 0.1, 0.51597],
    [121.3, 0.86597, 0.60275],
    [152.5, 1.71872, 0.36331],
    [171.5, 2.33203, 0.37375],
    [213.4, 2.95578, 0.36953]
  ]
} as const
