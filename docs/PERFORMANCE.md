# Performance baseline

Measured 2026-10-09 on the local Docker Desktop reference stack. These numbers are regression
baselines, not production capacity claims. The fixture is a 5,000-row, three-column CSV; requests
are sequential and execute against warm containers.

| Measurement                         | Before Phase 13 | After Phase 13 | Interpretation                                  |
| ----------------------------------- | --------------: | -------------: | ----------------------------------------------- |
| API health p95 (100 requests)       |         2.29 ms |        2.57 ms | No material change                              |
| Safe visual query p95 (30 requests) |     3,751.45 ms |       59.96 ms | Redis cache removes repeated object/DuckDB work |
| Safe visual query maximum           |     4,043.32 ms |    3,870.88 ms | Cold query remains expensive and bounded        |
| Dashboard list p95 (50 requests)    |        12.42 ms |       11.96 ms | No optimization justified                       |
| Upload plus profiling               |       198.55 ms |      306.39 ms | Run-to-run variation; no improvement claimed    |
| API memory after run                |       77.16 MiB |      73.68 MiB | Stable                                          |
| Analytics memory after run          |       70.55 MiB |      71.00 MiB | Stable                                          |
| Web memory after run                |       40.55 MiB |      36.64 MiB | Stable                                          |

The query cache key includes workspace, immutable version, and normalized request hash, expires in
60 seconds, and never bypasses authorization or query-history recording. Cache misses still use the
same constrained analytics boundary, timeout, and row limit. Reproduce with:

```powershell
$env:HIDATA_LOAD_LABEL='measurement'
.\.venv\Scripts\python.exe scripts\load\phase-13.py
```

Future capacity testing should add concurrent virtual users, larger fixture classes, cold-object
measurements, database saturation, and production-equivalent CPU/memory limits.
