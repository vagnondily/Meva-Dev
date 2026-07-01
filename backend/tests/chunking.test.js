import { test } from 'node:test'
import assert from 'node:assert'

// Réplique de la fonction de chunking pour test unitaire isolé
function chunkText(text, chunkSize = 800, overlap = 100) {
  const words = text.split(/\s+/)
  const chunks = []
  for (let i = 0; i < words.length; i += chunkSize - overlap) {
    const chunk = words.slice(i, i + chunkSize).join(' ').trim()
    if (chunk.length > 50) chunks.push(chunk)
  }
  return chunks
}

test('chunkText découpe correctement un texte long', () => {
  const text = Array(2000).fill('mot').join(' ')
  const chunks = chunkText(text)
  assert.ok(chunks.length > 1, 'un texte long doit produire plusieurs chunks')
})

test('chunkText ignore les fragments trop courts', () => {
  const chunks = chunkText('court')
  assert.strictEqual(chunks.length, 0)
})

test('chunkText gère un texte vide', () => {
  const chunks = chunkText('')
  assert.strictEqual(chunks.length, 0)
})
