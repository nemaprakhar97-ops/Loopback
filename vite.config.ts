import vinext from "vinext";
import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    strictPort: true,
    fs: { deny: [".env", ".env.*", ".dev.vars", "*.{crt,pem}", "**/.git/**"] },
  },
  plugins: [
    vinext(),
    cloudflare({
      configPath: "./wrangler.jsonc",
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
      // Workers AI only runs on Cloudflare and needs a login, so local dev skips it by default.
      remoteBindings: process.env.LOOPBACK_REMOTE_AI === "1",
    }),
  ],
});
