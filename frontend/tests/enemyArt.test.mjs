import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enemyArtImage, enemyArtPlace } from '../src/arkham/enemyArt.ts'

test('an enemy printed with its art elsewhere is known by its code, its image or its thumbnail', () => {
  for (const card of ['06349', 'c06349', '/img/arkham/ko/cards/06349.avif', 'https://x.test/img/arkham/thumbs/300/ko/cards/06349.jpg'])
    assert.equal(enemyArtPlace(card), 'top', card)
  assert.equal(enemyArtPlace('c85037'), 'landscape')
  for (const card of ['01160', 'c06348', '/img/arkham/cards/01160.avif', '', null, undefined]) assert.equal(enemyArtPlace(card), 'foot')
  assert.equal(enemyArtImage('/img/arkham/thumbs/300/ko/cards/06349.jpg'), '/img/arkham/thumbs/300/cards/06349.jpg')
  assert.equal(enemyArtImage('/img/arkham/ko/cards/01160.avif'), '/img/arkham/ko/cards/01160.avif')
})
