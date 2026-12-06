import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Port fixe : le CORS du backend n'autorise que http://localhost:5173.
  // strictPort : si 5173 est déjà pris, Vite s'arrête avec une erreur au lieu de
  // basculer en silence sur 5174 (ce qui provoquait « Impossible de joindre l'API »).
  server: { port: 5173, strictPort: true },
})
