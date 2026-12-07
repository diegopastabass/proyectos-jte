import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dos páginas en el mismo build:
//   /           landing pública (index.html)
//   /clientes/  portal interno con los accesos a cada dashboard (clientes/index.html)
// Al ser dos index.html reales, /clientes/ funciona en cualquier servidor estático
// sin reglas de reescritura.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        landing: 'index.html',
        clientes: 'clientes/index.html',
      },
    },
  },
})
