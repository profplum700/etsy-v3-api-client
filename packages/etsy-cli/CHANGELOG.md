# @profplum700/etsy-cli

## 2.5.8

### Patch Changes

- 3972397: Raise the minimum versions of runtime dependencies. The CLI now needs `commander` 15.1 and `table` 6.10.4. The MCP server now needs `@modelcontextprotocol/server` 2.6 and `@napi-rs/keyring` 2.1.3.
- Updated dependencies [755c645]
- Updated dependencies [3972397]
- Updated dependencies [3972397]
- Updated dependencies [7e8eb6e]
  - @profplum700/etsy-v3-api-client@5.1.0

## 2.5.7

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

## 2.5.6

### Patch Changes

- 32d5650: Update commander from 12.1.0 to 15.0.0. Command, option and argument syntax is unchanged. Commander 15 is ESM-only and needs Node 22.12 or later, which the package's `engines` (Node 24 or later) already requires. Behaviour change: commands now reject unexpected extra positional arguments with an error instead of ignoring them.
- 2fb5522: Bump `inquirer` from 12.10.0 to 14.2.3. The `auth configure` prompts are unchanged.
- 761ff28: Update chalk to v6
- Updated dependencies [f285f3f]
  - @profplum700/etsy-v3-api-client@4.1.0

## 2.5.5

### Patch Changes

- a147325: Add the local, read-only Etsy MCP server and publish the CLI with a semver dependency on the current Etsy client.
- Updated dependencies [a147325]
- Updated dependencies [a147325]
- Updated dependencies [a147325]
  - @profplum700/etsy-v3-api-client@4.0.0
