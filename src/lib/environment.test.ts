import { describe, expect, it } from 'vitest'
import { resolveEnvironmentMark } from './environment'

const PROD = 'https://jibblzpownddlodzmewj.supabase.co'
const TEST = 'https://snayznxraupndrdmhbak.supabase.co'

describe('resolveEnvironmentMark', () => {
  it("n'affiche rien en production ni chez un client en marque blanche", () => {
    expect(resolveEnvironmentMark(PROD, 'app.gestugroup.com')).toBeNull()
    expect(resolveEnvironmentMark(PROD, 'audit.cabinet.sn')).toBeNull()
  })
  it('signale la base de test, quelle que soit l’adresse', () => {
    for (const h of ['test.gestugroup.com', 'test-marque.gestugroup.com', 'app.gestugroup.com']) {
      expect(resolveEnvironmentMark(TEST, h)).toMatchObject({ label: 'TEST · snayz', tone: 'test' })
    }
    expect(resolveEnvironmentMark(TEST, 'localhost')).toMatchObject({ label: 'LOCAL · snayz', tone: 'test' })
  })
  it('alerte si un poste ou un site de test est relié à la production', () => {
    expect(resolveEnvironmentMark(PROD, 'localhost')).toMatchObject({ label: 'LOCAL · PRODUCTION', tone: 'danger' })
    expect(resolveEnvironmentMark(PROD, 'test.gestugroup.com')).toMatchObject({ label: 'TEST · PRODUCTION', tone: 'danger' })
  })
  it('ne marque pas une instance dédiée inconnue', () => {
    expect(resolveEnvironmentMark('https://base.client.sn', 'gestu.client.sn')).toBeNull()
  })
})
