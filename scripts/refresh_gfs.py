"""Extract four global 1° GFS forecast frames without downloading GRIB archives."""
import argparse
import datetime as dt
import hashlib
import json
import re
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

import eccodes as ec
import numpy as np

BASE = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
HOURS = (6, 12, 18, 24)
KEYS = (("UGRD", "10 m above ground"), ("VGRD", "10 m above ground"),
        ("TMP", "2 m above ground"), ("APCP", "surface"))
DECIMALS = (100, 100, 100, 10)
MISSING = -32768


def get(url, limit, span=None):
    headers = {"User-Agent": "Atmos Earth / github.com/michaltichygoole-ui/atmos-opendata"}
    if span:
        headers["Range"] = f"bytes={span[0]}-{span[1]}"
    with urlopen(Request(url, headers=headers), timeout=12) as response:
        if span and (response.status != 206 or not re.fullmatch(
                f"bytes {span[0]}-{span[1]}/[0-9]+", response.headers.get("Content-Range", ""))):
            raise ValueError("Unexpected response to GFS range request")
        data = response.read(limit + 1)
    if len(data) > limit or (span and len(data) != span[1] - span[0] + 1):
        raise ValueError("Unexpected GFS response size")
    return data


def filename(run, hour):
    return f"{BASE}/gfs.{run:%Y%m%d}/{run:%H}/atmos/gfs.t{run:%H}z.pgrb2.1p00.f{hour:03d}"


def messages(index, hour):
    lines = [line.split(":") for line in index.decode("ascii").splitlines()]
    spans = {}
    for row, following in zip(lines, lines[1:]):
        if len(row) < 6:
            continue
        key = tuple(row[3:5])
        if key not in KEYS or key in spans:
            continue
        expected = f"{hour - 6}-{hour} hour acc fcst" if key[0] == "APCP" else f"{hour} hour fcst"
        if row[5] == expected:
            start, end = int(row[1]), int(following[1]) - 1
            if not 0 <= start <= end or end - start >= 300_000:
                raise ValueError("Unexpected message span")
            spans[key] = (start, end)
    if len(spans) != len(KEYS):
        raise ValueError("GFS frame lacks required fields")
    return spans


def decode(raw, index, run, hour):
    gid = ec.codes_new_from_message(raw)
    try:
        geometry = {key: ec.codes_get(gid, key) for key in
                    ("Ni", "Nj", "latitudeOfFirstGridPointInDegrees", "longitudeOfFirstGridPointInDegrees",
                     "latitudeOfLastGridPointInDegrees", "longitudeOfLastGridPointInDegrees",
                     "iScansNegatively", "jScansPositively", "jPointsAreConsecutive", "alternativeRowScanning")}
        if list(geometry.values()) != [360, 181, 90.0, 0.0, -90.0, 359.0, 0, 0, 0, 0]:
            raise ValueError(f"Unexpected grid: {geometry}")
        if (ec.codes_get(gid, "dataDate"), ec.codes_get(gid, "dataTime"), ec.codes_get(gid, "endStep")) != (
                int(run.strftime("%Y%m%d")), int(run.strftime("%H00")), hour):
            raise ValueError("GFS message run or valid time does not match")
        if index == 3 and ec.codes_get(gid, "startStep") != hour - 6:
            raise ValueError("Unexpected precipitation accumulation interval")
        expected_units = ("m s**-1", "m s**-1", "K", "kg m**-2")
        if ec.codes_get(gid, "units") != expected_units[index]:
            raise ValueError(f"Unexpected units {ec.codes_get(gid, 'units')}")
        values = ec.codes_get_values(gid)
        if index == 2:
            values -= 273.15
        valid = np.isfinite(values) & (np.abs(values) < 900)
        scaled = np.rint(np.where(valid, values, 0) * DECIMALS[index])
        valid &= (scaled > MISSING) & (scaled <= 32767)
        if not valid.any():
            raise ValueError("Empty field")
        return np.where(valid, scaled, MISSING).astype("<i2").tobytes()
    finally:
        ec.codes_release(gid)


def refresh(out, now):
    cycle = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
    for lag in range(5):
        run = cycle - dt.timedelta(hours=6 * lag)
        try:
            last = messages(get(filename(run, HOURS[-1]) + ".idx", 200_000), HOURS[-1])
        except (OSError, ValueError):
            continue
        break
    else:
        raise RuntimeError("No complete GFS cycle from the last 24 hours")
    out.mkdir(parents=True, exist_ok=True)
    frames = []
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        temp = Path(tmp)
        for hour in HOURS:
            source = filename(run, hour)
            spans = last if hour == HOURS[-1] else messages(get(source + ".idx", 200_000), hour)
            payload = b"".join(decode(get(source, 300_000, spans[key]), index, run, hour)
                               for index, key in enumerate(KEYS))
            digest = hashlib.sha256(payload).hexdigest()
            name = f"gfs-{run:%Y%m%d%H}-{hour:03d}-{digest[:12]}.bin"
            (temp / name).write_bytes(payload)
            frames.append(dict(file=name, valid=(run + dt.timedelta(hours=hour)).isoformat(),
                               hour=hour, bytes=len(payload), sha256=digest, source=source))
        manifest = dict(version=1, model="NOAA GFS", run=run.isoformat(), resolution=1,
                        width=360, height=181, intervalHours=6, frames=frames)
        (temp / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        for frame in frames:
            (temp / frame["file"]).replace(out / frame["file"])
        (temp / "manifest.json").replace(out / "manifest.json")
        current = {frame["file"] for frame in frames}
        for old in out.glob("gfs-*.bin"):
            if old.name not in current:
                old.unlink()
    print(f"GFS {run.isoformat()}: {sum(frame['bytes'] for frame in frames):,} bytes in {len(frames)} frames")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--out", type=Path, required=True)
    args = cli.parse_args()
    refresh(args.out, dt.datetime.now(dt.timezone.utc))
