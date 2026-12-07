# Performance

Each of the four observed 1° GFS steps is 521,280 bytes uncompressed. The total published binary snapshot is 2,085,120 bytes, plus a manifest under 2 KB. The client requests only the active step, without prefetch, and maintains a two-frame memory cache (1,042,560 raw bytes). The service worker retains at most two downloaded frames. Browser module startup and rendering are separate from forecast fetches.

The scalar raster uses a 6-pixel sampling stride. Wind uses at most 1,600 particles and a 28 ms minimum draw interval, with fewer particles on smaller screens. Rendering and playback pause when the tab is hidden. Pixel 10 throughput, battery impact and sustained FPS have not been measured.
