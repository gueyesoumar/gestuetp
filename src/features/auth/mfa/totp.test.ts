import { describe, expect, it, vi } from 'vitest'
import { checkTotpCode, mfaIssuer, type TotpVerifier } from './totp'

function fakeMfa(codes: Record<string, string>, opts: { down?: string[]; limited?: boolean } = {}): TotpVerifier {
  return {
    challenge: vi.fn(async ({ factorId }) => opts.down?.includes(factorId)
      ? { data: null, error: { message: 'down', status: 500 } }
      : { data: { id: `ch-${factorId}` }, error: null }),
    verify: vi.fn(async ({ factorId, challengeId, code }) => {
      if (opts.limited) return { error: { message: 'rate limit', status: 429 } }
      const ok = challengeId === `ch-${factorId}` && codes[factorId] === code
      return { error: ok ? null : { message: 'invalid', status: 422 } }
    }),
  }
}

describe('checkTotpCode', () => {
  const codes = { microsoft: '111111', google: '222222' }
  const ids = ['microsoft', 'google']

  it('accepte le code de chaque authentificateur enregistré', async () => {
    expect(await checkTotpCode(fakeMfa(codes), ids, '111111')).toBe('valid')
    expect(await checkTotpCode(fakeMfa(codes), ids, '222222')).toBe('valid')
  })
  it('refuse un code qui ne correspond à aucun', async () => {
    expect(await checkTotpCode(fakeMfa(codes), ids, '999999')).toBe('invalid')
  })
  it('continue si un authentificateur est indisponible', async () => {
    expect(await checkTotpCode(fakeMfa(codes, { down: ['microsoft'] }), ids, '222222')).toBe('valid')
  })
  it('ne valide jamais sans authentificateur ni réponse du serveur', async () => {
    expect(await checkTotpCode(fakeMfa(codes), [], '111111')).toBe('unavailable')
    expect(await checkTotpCode(fakeMfa(codes, { down: ids }), ids, '111111')).toBe('unavailable')
  })
  it('s’arrête dès que la limite de tentatives est atteinte', async () => {
    const mfa = fakeMfa(codes, { limited: true })
    expect(await checkTotpCode(mfa, ids, '222222')).toBe('unavailable')
    expect(mfa.verify).toHaveBeenCalledTimes(1)
  })
})

describe('mfaIssuer', () => {
  it('signale les sites de test, pas la production', () => {
    expect(mfaIssuer('comply', 'test.gestugroup.com')).toBe('Gëstu ETP (test)')
    expect(mfaIssuer('comply', 'test-marque.gestugroup.com')).toBe('Gëstu ETP (test)')
    expect(mfaIssuer('comply', 'app.gestugroup.com')).toBe('Gëstu ETP')
    expect(mfaIssuer('regul', 'regul.exemple.sn')).toBe('Gëstu Regul')
  })
})
