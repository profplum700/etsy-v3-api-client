---
"@profplum700/etsy-v3-api-client": minor
---

The retry options in `rateLimiting` (`maxRetries`, `baseDelayMs`, `maxDelayMs`, `jitter`) now apply when `rateLimiting.enabled` is `false`. They used to be ignored, so a read that got a 429 was retried 3 times with the default backoff even with `maxRetries: 0`. If you set `enabled: false` together with any of these options, they now take effect; remove them to keep the defaults. Configs without them behave as before.
