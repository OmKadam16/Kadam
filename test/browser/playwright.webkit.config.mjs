// The browser tests in Safari's engine (WebKit). Run with `npm run test:safari`.
// WebKit is downloaded once with `npx playwright install webkit`.
// Screenshot baselines are kept apart from Chrome's, since the two engines
// draw text differently; refresh them after an approved visual change with
// `npm run test:safari -- --update-snapshots`.
import { defineConfig } from "@playwright/test";

import base from "./playwright.config.mjs";

export default defineConfig({
  ...base,
  snapshotPathTemplate: "{testDir}/__screenshots__/{platform}-webkit/{arg}{ext}",
  use: {
    ...base.use,
    channel: undefined,
    browserName: "webkit",
  },
});
