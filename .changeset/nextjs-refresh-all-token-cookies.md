---
"@profplum700/etsy-nextjs": patch
---

When the server client refreshes a user's tokens, it now updates all five token cookies, not only the combined one (`etsy-tokens`, or your `cookieName`). Before, `etsy_refresh_token` kept a token that Etsy had already invalidated, so a later `POST /refresh` answered 500. The cookies now last 30 days from the latest refresh, as they do after sign-in and after a middleware refresh; the server client used to set 90 days on the combined cookie. A client created with a different `cookieName` from the configured one still updates only its own cookie.
