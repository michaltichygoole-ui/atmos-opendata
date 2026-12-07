# Wind engine

GFS provides U and V in m/s. East-positive U advances longitude, corrected by cosine latitude; north-positive V advances latitude. The result is projected back to screen coordinates. Seeding and particle lifetimes are randomized, but velocities come exclusively from the bilinear GFS samples. The shader compositor handles the map; trajectories are drawn by bounded Canvas 2D and composited above it.

Mercator cutoffs, missing cells and off-screen particles cause reseeding. Longitude wraps across the data boundary. Motion is accelerated visually; this is a trajectory display, not trajectory forecasting. It stops while the map moves, while the tab is hidden or when reduced-motion preference applies. The implementation uses actual discrete fields and no interpolation between times.
