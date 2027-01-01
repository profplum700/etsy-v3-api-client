# @profplum700/etsy-mcp-server

## 1.1.1

### Patch Changes

- 3972397: Raise the minimum versions of runtime dependencies. The CLI now needs `commander` 15.1 and `table` 6.10.4. The MCP server now needs `@modelcontextprotocol/server` 2.6 and `@napi-rs/keyring` 2.1.3.
- Updated dependencies [755c645]
- Updated dependencies [3972397]
- Updated dependencies [3972397]
- Updated dependencies [7e8eb6e]
  - @profplum700/etsy-v3-api-client@5.1.0

## 1.1.0

### Minor Changes

- b595a7a: Add offline doctor diagnostics, connected-shop listing details for copy and tag review, and platform-specific setup instructions for six local MCP clients. Diagnose native credential-module failures without exposing their messages and reject duplicate read scopes. Validate packed npm installations and stdio handshakes in the existing operating-system CI matrix.
  
  Fix CLI startup through npm executable symlinks on macOS and Linux.

### Patch Changes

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

## 1.0.1

### Patch Changes

- 15f1dcf: Update @modelcontextprotocol/server from 2.1.0 to 2.3.0. The server already builds a new McpServer per connection through serveStdio, so the one-connection-per-server rule in 2.3.0 does not affect it. Tool registration and the stdio transport are unchanged.
- f94bf66: Update the `open` runtime dependency to ^11.0.4.
- Updated dependencies [f285f3f]
  - @profplum700/etsy-v3-api-client@4.1.0

## 1.0.0

### Major Changes

- a147325: Add the local, read-only Etsy MCP server and publish the CLI with a semver dependency on the current Etsy client.

### Patch Changes

- a147325: Retry persistence of Etsy-rotated tokens without repeating OAuth refresh, fence refresh persistence against concurrent token updates or clears, preserve legacy synchronous `refreshSave` clearing behavior while requiring a paired clear callback for new async persistence, preserve quota-probe response identity for safe exhausted-quota recovery (custom transports must migrate from uncorrelated `updateFromHeaders` calls to the reservation-aware API), keep active-listing pagination metadata within its accepted offset limit, accept listing IDs returned by the list tool, page large inventory results, validate local OAuth callback addresses, verify same-listing price targets from one final inventory snapshot, and include required `property_values` in non-variation inventory examples.
- Updated dependencies [a147325]
- Updated dependencies [a147325]
- Updated dependencies [a147325]
  - @profplum700/etsy-v3-api-client@4.0.0
