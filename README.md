# animus-subject-zenodo-records

Zenodo records subject backend for Animus.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-zenodo-records --require-signature
```

## Configuration

Optional environment:

- `ZENODO_API_URL` defaults to `https://zenodo.org/api`.
- `ZENODO_WEB_URL` defaults to `https://zenodo.org`.
- `ZENODO_QUERY` controls the Zenodo records search query. Defaults to `open science`.
- `ZENODO_SORT` controls the Zenodo sort order. Defaults to `mostrecent`.
- `ZENODO_LIMIT` limits returned records from 1 to 100. Defaults to `10`.
- `ZENODO_RESOURCE_TYPE` applies a local resource type filter such as `dataset`, `publication`, or `software`.
- `ZENODO_LICENSE` applies a local license id filter such as `cc-by-4.0`.
- `ZENODO_LOCAL_QUERY` applies a local text query after fetch.

## Subject Kind

This plugin serves `zenodo.record` subjects. Subject ids are shaped as:

```text
zenodo.record:20446523
```

The backend reads Zenodo's public records API:

- `https://zenodo.org/api/records`
- `https://zenodo.org/api/records/{record_id}`

Record title, DOI, publication date, resource type, creators, keywords, license,
files, stats, links, and raw Zenodo metadata are preserved in `custom`.

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
