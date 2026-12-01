#!/usr/bin/env bash
set -euo pipefail
walk_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_root="${XPLANE_SDK:-$walk_dir/../plugin/vendor/xpsdk}"
[[ "$(uname -m)" == x86_64 && "$(uname -s)" == Linux ]] || { echo 'Este build exige Linux x86_64.' >&2; exit 1; }
for header in XPLMPlugin XPLMUtilities XPLMDataAccess XPLMProcessing XPLMCamera XPLMDisplay XPLMMenus XPLMScenery XPLMGraphics; do
  [[ -f "$sdk_root/CHeaders/XPLM/$header.h" ]] || { echo "SDK oficial incompleto: $header.h. Defina XPLANE_SDK." >&2; exit 1; }
done
bash "$walk_dir/scripts/test.sh"
mkdir -p "$walk_dir/build/BMAirWalkaround/lin_x64"
g++ -std=c++17 -shared -fPIC -O2 -Wall -Wextra -Werror -fvisibility=hidden \
  -DLIN=1 -DAPL=0 -DIBM=0 -DXPLM200 -DXPLM210 -DXPLM300 -DXPLM301 -DXPLM303 \
  -I "$sdk_root/CHeaders/XPLM" "$walk_dir/src/main.cpp" \
  -o "$walk_dir/build/BMAirWalkaround/lin_x64/BMAirWalkaround.xpl"
cp "$walk_dir/README.md" "$walk_dir/build/BMAirWalkaround/README.md"
cp "$walk_dir/../LICENSE" "$walk_dir/build/BMAirWalkaround/LICENSE.txt"
printf '%s\n' 'local.bmair.walkaround.v1' > "$walk_dir/build/BMAirWalkaround/BM-AIR-WALKAROUND.txt"
python3 - "$walk_dir/build/BMAirWalkaround/lin_x64/BMAirWalkaround.xpl" <<'PY'
import subprocess, sys
output=subprocess.check_output(['nm','-D',sys.argv[1]],text=True)
for name in ['XPluginStart','XPluginStop','XPluginEnable','XPluginDisable','XPluginReceiveMessage']:
    if not any(line.split()[-2:]==['T',name] for line in output.splitlines()):
        raise SystemExit('Export SDK ausente: '+name)
print('Modulo ELF com as cinco entradas do SDK verificadas.')
PY
tar -C "$walk_dir/build" -czf "$walk_dir/build/BMAirWalkaround-linux-x86_64.tar.gz" BMAirWalkaround
echo "Pacote: $walk_dir/build/BMAirWalkaround-linux-x86_64.tar.gz"
