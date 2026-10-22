// Astro settings. See https://docs.astro.build/en/reference/configuration-reference/
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://whorunsmytown.org",
  // Every page URL ends in a slash, e.g. /zz/example-county/
  trailingSlash: "always",
});
