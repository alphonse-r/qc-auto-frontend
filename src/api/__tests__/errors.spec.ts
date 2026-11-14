import { describe, expect, it } from 'vitest'

import { detailOf, errorFromResponse, MESSAGES, toApiError } from '@/api/errors'

describe('errorFromResponse : la table des erreurs (contrat, section 1 ; regles.md, section 7)', () => {
  it.each([
    [401, 'unauthenticated'],
    [403, 'forbidden'],
    [404, 'notFound'],
    [409, 'conflict'],
    [411, 'tooLarge'],
    [413, 'tooLarge'],
    [422, 'invalid'],
    [429, 'tooManyRequests'],
    [502, 'upstream'],
    [503, 'unavailable'],
    [500, 'server'],
    [418, 'unexpected'],
  ])('%i donne la nature %s', (status, kind) => {
    expect(errorFromResponse(status, null).kind).toBe(kind)
  })

  it('affiche le detail de QC-auto tel quel quand il est une phrase (404, 409, 422)', () => {
    expect(errorFromResponse(404, { detail: 'Run 42 inconnu' }).message).toBe('Run 42 inconnu')
    expect(
      errorFromResponse(422, { detail: 'Aucune campagne ne correspond à ce lot.' }).message,
    ).toBe('Aucune campagne ne correspond à ce lot.')
  })

  it("met la phrase des règles d'interface, puis le detail, pour 413, 502 et 503", () => {
    const error = errorFromResponse(503, { detail: 'Base de données indisponible' })
    expect(error.message).toBe(`${MESSAGES.unavailable}\nBase de données indisponible`)
    expect(error.detail).toBe('Base de données indisponible')
    expect(errorFromResponse(502, null).message).toBe(MESSAGES.upstream)
    expect(
      errorFromResponse(413, { detail: 'Fichier trop volumineux : 2048 Mo au plus' }).message,
    ).toBe(`${MESSAGES.tooLarge}\nFichier trop volumineux : 2048 Mo au plus`)
  })

  it("ne lit jamais une liste de validation, ni la valeur reçue qu'elle recopie (input)", () => {
    const body = {
      detail: [
        {
          loc: ['query', 'limit'],
          msg: 'Input should be less',
          type: 'value_error',
          input: 'secret@exemple.test',
        },
      ],
    }
    const error = errorFromResponse(422, body)
    expect(error.message).toBe(MESSAGES.invalid)
    expect(error.detail).toBeNull()
    expect(JSON.stringify(error)).not.toContain('secret@exemple.test')
    expect(error.message).not.toContain('secret')
  })

  it("ne lit pas le corps d'un 429 : message fixe, même avec un detail", () => {
    const error = errorFromResponse(429, { detail: 'texte venu de nginx' })
    expect(error.message).toBe('Trop de tentatives. Réessayez dans un instant.')
    expect(error.detail).toBeNull()
  })

  it("garde le detail d'un 401, pour le message unique de la connexion", () => {
    const error = errorFromResponse(401, { detail: 'E-mail ou mot de passe incorrect' })
    expect(error.message).toBe(MESSAGES.unauthenticated)
    expect(error.detail).toBe('E-mail ou mot de passe incorrect')
  })

  it('dit quand « Réessayer » a un sens', () => {
    expect(errorFromResponse(503, null).retryable).toBe(true)
    expect(errorFromResponse(502, null).retryable).toBe(true)
    expect(errorFromResponse(403, null).retryable).toBe(false)
    expect(errorFromResponse(422, null).retryable).toBe(false)
  })
})

describe('toApiError', () => {
  it('garde une ApiError telle quelle, et rend toute autre erreur « Réponse inattendue du serveur. »', () => {
    const original = errorFromResponse(503, null)
    expect(toApiError(original)).toBe(original)
    const other = toApiError(new TypeError('message technique'))
    expect(other.kind).toBe('unexpected')
    expect(other.message).toBe(MESSAGES.unexpected)
    expect(other.message).not.toContain('technique')
  })
})

describe('detailOf', () => {
  it('ne rend que les phrases non vides', () => {
    expect(detailOf({ detail: 'Lot introuvable dans IDAH' })).toBe('Lot introuvable dans IDAH')
    expect(detailOf({ detail: '   ' })).toBeNull()
    expect(detailOf({ detail: [] })).toBeNull()
    expect(detailOf({ autre: 'x' })).toBeNull()
    expect(detailOf('<html>502 Bad Gateway</html>')).toBeNull()
    expect(detailOf(null)).toBeNull()
  })
})
