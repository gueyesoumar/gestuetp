import { describe, expect, it } from 'vitest'
import { repriseWarning, type CarryResult } from './repriseOutcome'

const base: CarryResult = { copied: 3, failed: 0, skipped: 0, expired: 0, expired_manual: 0, aborted: false }

describe('repriseWarning', () => {
  it('ne signale rien sans reprise ou si tout est repris', () => {
    expect(repriseWarning({})).toBeNull()
    expect(repriseWarning({ carried: null, reprise_failed: false })).toBeNull()
    expect(repriseWarning({ carried: { ...base, expired: 2 } })).toBeNull()
  })
  it('additionne échecs et copies non tentées', () => {
    expect(repriseWarning({ carried: { ...base, failed: 1, skipped: 4 } })).toContain('5 preuves n’ont pas été copiées')
    expect(repriseWarning({ carried: { ...base, failed: 1 } })).toContain('1 preuve n’a pas été copiée')
  })
  it('signale les preuves expirées à redemander à la main', () => {
    expect(repriseWarning({ carried: { ...base, expired: 3, expired_manual: 2 } })).toContain('2 preuves expirées')
  })
  it('signale une reprise impossible', () => {
    expect(repriseWarning({ carried: { ...base, aborted: true } })).toContain('n’ont pas pu être reprises')
    expect(repriseWarning({ carried: null, reprise_failed: true })).toContain('part de zéro')
  })
})
