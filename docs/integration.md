# API v1

Read api/v1/manifest.json and resolve its endpoint filenames against api/v1/. Every document has schemaVersion, createdAt, updatedAt, provenance and status. Unknown added fields can be ignored. Reject unknown schema versions. Sources distinguish upstream data rights from service access. Identifiers remain stable.

Configuration v1 supplies minClientSchema and providerOrder. Only preinstalled IDs may be prioritized. The client preserves its location compatibility checks, local settings and fallback. Health status describes sample endpoint availability. For NWS, the check validates the point discovery response. It does not retrieve the downstream hourly forecast. Stale health reports should not disable local providers.

The portal has no endpoint for individualized forecasting or bulk files. Coverage labels describe upstream service domains and are informational; actual routing follows the app adapters.
