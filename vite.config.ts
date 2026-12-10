import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { buildVersionPlugin } from '@cloistr/vite-config/build-version'

// buildVersionPlugin writes dist/version.json (commit, ref, pipeline, builtAt)
// so a deploy can be checked against the commit it actually serves.
export default defineConfig({
  plugins: [react(), buildVersionPlugin()],
  resolve: {
    dedupe: ['react', 'react-dom', '@cloistr/auth'],
  },
})
