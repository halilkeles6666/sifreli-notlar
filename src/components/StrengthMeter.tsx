import { estimateStrength } from '../lib/passphrase'

export function StrengthMeter({ value }: { value: string }) {
  if (!value) return null
  const { bits, score, label } = estimateStrength(value)
  return (
    <div className="strength" data-score={score}>
      <div className="strength-bar">
        <span style={{ width: `${Math.min(100, bits)}%` }} />
      </div>
      <small>
        {label} · ~{bits} bit
      </small>
    </div>
  )
}
