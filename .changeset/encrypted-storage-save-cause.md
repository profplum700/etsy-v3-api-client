---
"@profplum700/etsy-v3-api-client": patch
---

When `EncryptedFileTokenStorage.save()` fails, the error it throws now carries the original error as `cause`. The message is unchanged.
