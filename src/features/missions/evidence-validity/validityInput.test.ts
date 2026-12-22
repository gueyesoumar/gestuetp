import { describe, expect, it } from 'vitest'
import { readValidityInput } from './validityInput'

describe('readValidityInput', () => {
  it('n’efface jamais la date sur une saisie incomplète ou vide', () => {
    expect(readValidityInput('', false, '2027-01-31')).toEqual({ kind: 'invalid' })
    expect(readValidityInput('', true, '2027-01-31')).toEqual({ kind: 'unchanged' })
  })
  it('n’enregistre pas une valeur inchangée', () => {
    expect(readValidityInput('2027-01-31', true, '2027-01-31')).toEqual({ kind: 'unchanged' })
  })
  it('refuse une date hors bornes et enregistre une date valide', () => {
    expect(readValidityInput('0020-01-31', false, '')).toEqual({ kind: 'invalid' })
    expect(readValidityInput('2027-06-30', true, '2027-01-31')).toEqual({ kind: 'save', value: '2027-06-30' })
  })
})
