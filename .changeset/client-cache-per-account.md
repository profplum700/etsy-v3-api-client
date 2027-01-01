---
"@profplum700/etsy-v3-api-client": patch
---

Clients for different Etsy accounts that share one `caching.storage` no longer read each other's cached responses (#102). Each cache key now starts with the numeric Etsy user ID from the front of the access token, so clients for the same account still share entries, also after a token refresh. No other part of a token goes into a key. A client whose token has no user ID at the front keeps its entries to itself. Entries cached by earlier versions are not read any more and expire with their TTL.
