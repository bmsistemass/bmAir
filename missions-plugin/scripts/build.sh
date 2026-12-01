#!/usr/bin/env bash
set -euo pipefail
panel_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_root="${XPLANE_SDK:-$panel_dir/../plugin/vendor/xpsdk}"
[[ "$(uname -m)" == x86_64 && "$(uname -s)" == Linux ]] || { echo 'Este build exige Linux x86_64.' >&2; exit 1; }
[[ -f "$sdk_root/CHeaders/XPLM/XPLMDisplay.h" ]] || { echo 'Defina XPLANE_SDK para o SDK oficial 4.4.' >&2; exit 1; }
python3 - "$sdk_root/CHeaders/XPLM/XPLMDisplay.h" <<'PY'
from pathlib import Path
import sys
if 'XPLMWindowSetURL' not in Path(sys.argv[1]).read_text():
    raise SystemExit('SDK sem navegador integrado; necessario SDK 4.4.')
PY
bash "$panel_dir/scripts/test.sh"
mkdir -p "$panel_dir/build/BMAirMissions/lin_x64"
g++ -std=c++17 -shared -fPIC -O2 -Wall -Wextra -Werror -fvisibility=hidden \
  -DLIN=1 -DAPL=0 -DIBM=0 -DXPLM200 -DXPLM210 -DXPLM300 -DXPLM301 -DXPLM303 \
  -DXPLM400 -DXPLM411 -DXPLM420 -DXPLM430 -DXPLM440 \
  -I "$sdk_root/CHeaders/XPLM" "$panel_dir/src/main.cpp" \
  -o "$panel_dir/build/BMAirMissions/lin_x64/BMAirMissions.xpl"
cp -a "$panel_dir/ui" "$panel_dir/build/BMAirMissions/"
cp "$panel_dir/README.md" "$panel_dir/build/BMAirMissions/README.md"
cp "$panel_dir/../LICENSE" "$panel_dir/build/BMAirMissions/LICENSE.txt"
printf '%s\n' 'local.bmair.missions.v1' > "$panel_dir/build/BMAirMissions/BM-AIR-MISSIONS.txt"
python3 - "$panel_dir/build/BMAirMissions/lin_x64/BMAirMissions.xpl" <<'PY'
import subprocess, sys
output=subprocess.check_output(['nm','-D',sys.argv[1]],text=True)
for name in ['XPluginStart','XPluginStop','XPluginEnable','XPluginDisable','XPluginReceiveMessage']:
    if not any(line.split()[-2:]==['T',name] for line in output.splitlines()):
        raise SystemExit('Export SDK ausente: '+name)
print('Modulo ELF: cinco entradas SDK verificadas.')
PY
tar -C "$panel_dir/build" -czf "$panel_dir/build/BMAirMissions-linux-x86_64.tar.gz" BMAirMissions
echo "Pacote: $panel_dir/build/BMAirMissions-linux-x86_64.tar.gz"
