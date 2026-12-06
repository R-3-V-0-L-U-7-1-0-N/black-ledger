import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom)[\\/]/ },
            { name: 'vendor-socket', test: /node_modules[\\/](socket\.io-client|engine\.io-client)[\\/]/ },
            { name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/ },
            { name: 'ledger-advisor', test: /src[\\/]engine[\\/]ledgerAdvisor/ },
            { name: 'engine-core', test: /src[\\/]engine[\\/]/ },
          ],
        },
      },
    },
  },
})