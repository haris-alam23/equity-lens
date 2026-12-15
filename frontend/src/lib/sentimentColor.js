// Sentiment cell colors from design/STEP4.md. v is a score from -1 to 1.
const DARK = { neutral: [38, 84, 77], pos: [134, 224, 188], neg: [242, 139, 122] }
const LIGHT = { neutral: [196, 214, 206], pos: [31, 122, 100], neg: [184, 67, 47] }

export function sentimentColor(v, light = false) {
  const set = light ? LIGHT : DARK
  const t = Math.pow(Math.min(Math.abs(v) / 0.6, 1), 0.75)
  const to = v >= 0 ? set.pos : set.neg
  return `rgb(${set.neutral.map((c, i) => Math.round(c + (to[i] - c) * t)).join(',')})`
}

// Text color for a score; values close to zero stay neutral.
export const toneColor = (v, light = false) =>
  Math.abs(v) < 0.05 ? undefined : v > 0 ? (light ? 'var(--panel-pos)' : 'var(--pos)') : light ? 'var(--panel-neg)' : 'var(--neg)'
