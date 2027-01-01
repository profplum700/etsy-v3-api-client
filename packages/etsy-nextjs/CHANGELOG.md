# @profplum700/etsy-nextjs

## 2.6.0

### Minor Changes

- c328720: Add `createEtsyMiddleware()`, exported from `@profplum700/etsy-nextjs/middleware`. It refreshes the user's Etsy tokens when they are close to expiry (within 5 minutes by default), before Server Components render. It sends the new tokens to the browser and passes them on to the rest of the request. Before this, the client refreshed during a Server Component render, where the new tokens could not be saved, so Etsy's single-use refresh token was spent and the user had to authorise again (#111). Concurrent requests share one refresh. If Etsy refuses the refresh, the request passes through unchanged. The OAuth refresh route and the middleware now share their token request and cookie-writing code.
- d17cfac: Security and correctness fixes:
  
  - `getEtsyServerClient()` now builds a new client for each call, from the current request's cookies. Before, it cached the first request's client in a module variable, so on a running server every later request, whoever sent it, used the first user's Etsy tokens.
  - The OAuth callback's `success_url` and the logout route's `redirect_url` now accept only paths on your own origin. Anything else redirects to `/`. Before, they could send users to any site (an open redirect).
  - `createEtsyApiRoute()` was a stub that returned placeholder JSON with status 200 (and a `public` cache header when caching was on) without calling Etsy. Its handlers now answer `501 Not Implemented`. Write your own Route Handlers that call `getEtsyServerClient()`; a generic proxy is tracked in #107.
  - README: config examples include `sharedSecret`; the client-component example calls your Route Handlers instead of building `EtsyClient` in the browser; it documents that a token refresh during a Server Component render can't save the new tokens; the SSG/ISR examples and the `getListingsByShop` usage are corrected.
- 397d869: `createEtsyApiRoute()` now works; it used to answer `501 Not Implemented`. It is the server side of the proxy that the `@profplum700/etsy-react` hooks use through `createEtsyProxyClient()` (#107).
  
  For each request, it builds the client from that user's token cookies, runs one allowlisted method, and returns the result or the typed Etsy error. It accepts only `POST` from your own origin and never caches responses. The config is now optional, and its old fields are ignored. It needs the `@profplum700/etsy-v3-api-client` release that adds `createEtsyProxyHandler()`.
  
  `getEtsyServerClient()` and `createEtsyServerClient()` now throw `EtsyAuthError` with code `NO_TOKENS` when the token cookie is missing or unreadable. They used to throw a plain `Error`. The message is the same, and `EtsyAuthError` extends `Error`.

### Patch Changes

- 30c182c: `getEtsyServerClient()` and `createEtsyServerClient()` now share one rate limiter per API key within the server process. Clients are still built per request, but the local per-second and per-day throttle counts across requests again. The shared limiter needs `@profplum700/etsy-v3-api-client` with `rateLimiting.limiter`; with an older version each client keeps its own limiter, as before.
- Updated dependencies [89f2d12]
- Updated dependencies [ad1de6c]
- Updated dependencies [a34f44b]
- Updated dependencies [63e14a7]
- Updated dependencies [c9cb381]
- Updated dependencies [2c83c1a]
- Updated dependencies [4c76294]
- Updated dependencies [397d869]
- Updated dependencies [30c182c]
- Updated dependencies [92a6e44]
- Updated dependencies [2561b36]
- Updated dependencies [ea03e73]
  - @profplum700/etsy-v3-api-client@5.0.0

## 2.5.5

### Patch Changes

- a147325: Add the local, read-only Etsy MCP server and publish the CLI with a semver dependency on the current Etsy client.
- Updated dependencies [a147325]
- Updated dependencies [a147325]
- Updated dependencies [a147325]
  - @profplum700/etsy-v3-api-client@4.0.0
