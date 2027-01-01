# @profplum700/etsy-admin-ui

## 2.5.6

### Patch Changes

- f5b5296: README: the direct `EtsyClient` example used a nonexistent `apiKey` field. It now uses `keystring`, `sharedSecret` and tokens, and saves refreshed tokens. Public web apps should use the proxy client from `createEtsyProxyClient()` instead (#107). A new warning explains that using `EtsyClient` directly in the browser puts the shared secret there, which suits only trusted environments such as internal tools.
- Updated dependencies [89f2d12]
- Updated dependencies [ad1de6c]
- Updated dependencies [a34f44b]
- Updated dependencies [63e14a7]
- Updated dependencies [c9cb381]
- Updated dependencies [2c83c1a]
- Updated dependencies [4c76294]
- Updated dependencies [f5b5296]
- Updated dependencies [397d869]
- Updated dependencies [397d869]
- Updated dependencies [30c182c]
- Updated dependencies [92a6e44]
- Updated dependencies [2561b36]
- Updated dependencies [ea03e73]
  - @profplum700/etsy-v3-api-client@5.0.0
  - @profplum700/etsy-react@2.6.0

## 2.5.5

### Patch Changes

- a147325: Add the local, read-only Etsy MCP server and publish the CLI with a semver dependency on the current Etsy client.
- Updated dependencies [a147325]
- Updated dependencies [a147325]
- Updated dependencies [a147325]
- Updated dependencies [a147325]
  - @profplum700/etsy-react@2.5.5
  - @profplum700/etsy-v3-api-client@4.0.0
