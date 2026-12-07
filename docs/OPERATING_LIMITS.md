# Operating limits

Fetch at most five compact inventories to find a complete recent cycle, then at most three more inventories and sixteen byte ranges. Bound inventories to 200 KB and individual GRIB messages to 300 KB. A scheduled artifact contains four compact steps and no original GRIB archives. The workflow retains its existing twice-daily schedule and shared concurrency guard. Failed refreshes leave the prior site available.

One frame per request, two frames in memory and two in offline storage. No bulk tile prefetch, backend or paid fallback. Open-Meteo is a bounded point request per intentional selection and a lookup per submitted city query. The free host and Pages both impose their own caps. Usage of their services does not grant capacity beyond those caps.
