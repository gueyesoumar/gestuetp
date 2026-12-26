import { defineConfig } from 'vitest/config'

// Config dédiée aux tests unitaires (logique pure). Environnement node, pas de
// plugins UI : fonctions pures, et hooks rendus sans DOM (useControlForm.test.tsx).
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
