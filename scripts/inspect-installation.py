#!/usr/bin/env python3
"""Inspeção somente leitura. Ex.: python3 scripts/inspect-installation.py '/caminho/X-Plane 12'."""
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
report = {"installation": str(root), "log": None, "datarefs": [], "airports": {}, "aircraft": []}
log = root / "Log.txt"
if log.exists():
    with log.open(errors="replace") as handle:
        report["log"] = handle.readline().strip()
refs = {
    "sim/flightmodel/position/latitude", "sim/flightmodel/position/longitude",
    "sim/flightmodel/position/groundspeed", "sim/flightmodel/failures/onground_any",
    "sim/time/paused", "sim/flightmodel/weight/m_fuel_total", "sim/time/is_in_replay",
}
ref_file = root / "Resources/plugins/DataRefs.txt"
if ref_file.exists():
    for line in ref_file.read_text(errors="replace").splitlines():
        if line.split(maxsplit=1) and line.split(maxsplit=1)[0] in refs:
            report["datarefs"].append(line)
apt = root / "Global Scenery/Global Airports/Earth nav data/apt.dat"
current = None
if apt.exists():
    with apt.open(errors="replace") as handle:
        for line in handle:
            fields = line.split()
            if not fields:
                continue
            if fields[0] in ("1", "16", "17"):
                current = fields[4] if len(fields) > 4 and fields[4] in ("SBFZ", "SBJU", "SNIG") else None
                if current:
                    report["airports"][current] = {"header": line.strip()}
            elif current and fields[:2] in (["1302", "datum_lat"], ["1302", "datum_lon"]):
                report["airports"][current][fields[1]] = float(fields[2])
acf = root / "Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf"
if acf.exists():
    for line in acf.read_text(errors="replace").splitlines():
        if line.startswith(("P acf/_m_empty ", "P acf/_m_max ", "P acf/_m_fuel_max_tot ")):
            report["aircraft"].append(line)
print(json.dumps(report, ensure_ascii=False, indent=2))
