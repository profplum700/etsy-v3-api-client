---
"@profplum700/etsy-v3-api-client": patch
---

Installing the client no longer installs `@eslint/js`. It was listed as a runtime dependency by mistake: only this repository's lint configuration uses it. The package now has no runtime dependencies.
