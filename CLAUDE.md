# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Graphman Client (`@layer7/graphman`, v2.0) is a stand-alone Node.js (>=16.15) CLI for the Layer7 API Gateway Graphman (GraphQL) API. Only optional dependency is `diff`; dev deps are jest + reporters.

## Commands

- Run CLI: `node cli-main.js <operation> [--options]` (or `graphman.sh` / `graphman.bat`; `GRAPHMAN_HOME` overrides the home dir used to find `graphman.configuration`, `schema/`, `queries/`).
- Per-operation help: `node cli-main.js <operation> --help`.
- Tests: `npm test` (jest, `--runInBand`); single file: `npx jest tests/export.test.js`; by name: `npx jest -t "pattern"`. Other scripts: `test:coverage`, `test:report`, `test:ci`. See [TESTING.md](TESTING.md).
- Tests under `tests/` that shell out to the CLI use `GRAPHMAN_HOME` / `GRAPHMAN_ENTRYPOINT` env vars (see TESTING.md); fixtures live in `build/tests/`. No lint/build step exists.

## Architecture

- Entry: `cli-main.js` → `modules/main.js`. `main.call` parses args (`args-parser.js`), calls `graphman.init` (loads `graphman.configuration`, schema metadata), resolves the operation, validates args (`args-validator.js`), then `operation.run(operation.initParams(params, config))`.
- **Operations**: one file per op, `modules/graphman-operation-<name>.js`, exposing `usage`, `initParams`, `run`. The list is hard-coded in `SUPPORTED_OPERATIONS` in `modules/graphman.js`; adding an op requires adding it there plus the module file.
- **`modules/graphman.js`** is the core: schema version lists (`SCHEMA_VERSION`, `SCHEMA_VERSIONS`, `ORDERED_SCHEMA_VERSIONS`), `SUPPORTED_REQUEST_LEVEL_OPTIONS`, `SUPPORTED_EXTENSIONS`, and `SCHEMA_FEATURE_SINCE` (feature gates by schema version, constants in `graphman-utils.js`). Supporting a new gateway version means: new directories under `schema/vX.Y.Z` and `queries/vX.Y.Z`, plus updating the version arrays here.
- **Schema-driven**: `graphql-schema.js` reads the per-version schema in `schema/`; `graphql-query.js` builds queries; `queries/*.gql|json` hold default/custom queries (per-version overrides in `queries/vX.Y.Z`). Entity reviser (`graphql-entity-reviser*.js`) reshapes entities across versions. `graphman-bundle.js` holds bundle processing (sanitizing, mappings, non-entity data).
- **Request options**: `--options.<name>` values listed in `SUPPORTED_REQUEST_LEVEL_OPTIONS`. For schema >= v11.2.3 they go in the request body under `extensions.options` (typed, `override.` prefix dropped); for older schemas they are URL query parameters. `bundleDefaultAction` is client-only and deliberately not forwarded. Design: [docs/graphman-request-options-design.md](docs/graphman-request-options-design.md).
- **Extensions**: `modules/graphman-extension-*.js` (pre-request, post-export, pre-import, post-revise, post-renew, diff, policy-code validator, http proxy) are enabled through `options.extensions` in config and registered via `utils.extensions`. They are excluded from jest coverage.
- **HTTP**: `http-utils.js` handles gateway calls (mTLS key/cert, credentials, proxies configured in `graphman.configuration`). Mutations require `allowMutations: true` on the gateway config.
- Errors: throw a string or `GraphmanOperationError` for clean user-facing messages; anything else prints name/message and sets exit code 1 (`tests/exit-codes.test.js`).

## Notes

- `graphman.configuration` ships with sample credentials/gateway/proxy entries; treat it as a template.
- `configAsCode/`, `samples/`, `postman/` are supporting assets, not core code.
