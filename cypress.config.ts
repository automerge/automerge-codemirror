import { defineConfig } from "cypress"
import react from "@vitejs/plugin-react"
import wasm from "vite-plugin-wasm"

export default defineConfig({
  component: {
    devServer: {
      framework: "react",
      bundler: "vite",
      viteConfig: {
        plugins: [wasm(), react()],

        server: {
          fs: {
            strict: false,
          },
        },
      },
    },
  },
})
