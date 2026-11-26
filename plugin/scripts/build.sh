#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
: "${XPLANE_SDK:?Defina XPLANE_SDK para o SDK oficial 4.4 contendo CHeaders/XPLM; ou use npm run prepare:3d.}"
python3 - "$XPLANE_SDK" <<'PY'
import sys
from pathlib import Path
root=Path(sys.argv[1]); names=['XPLMInstance.h','XPLMDefs.h','XPLMScenery.h','XPLMPlanes.h','XPLMDataAccess.h','XPLMPlugin.h','XPLMProcessing.h','XPLMUtilities.h']
for name in names:
    if not (root/'CHeaders/XPLM'/name).is_file(): raise SystemExit('SDK oficial incompleto: '+name)
if 'XPLMCreateInstanceEx' not in (root/'CHeaders/XPLM/XPLMInstance.h').read_text(): raise SystemExit('Necessário SDK oficial 4.4 com XPLMCreateInstanceEx.')
PY
python3 "$plugin_dir/../scripts/generate-plugin-profile.py"
if command -v cmake >/dev/null; then
  cmake -S "$plugin_dir" -B "$plugin_dir/build" -DXPLANE_SDK="$XPLANE_SDK" -DCMAKE_BUILD_TYPE=Release
  cmake --build "$plugin_dir/build" --parallel
  ctest --test-dir "$plugin_dir/build" --output-on-failure
else
  echo 'CMake ausente: compilando diretamente com g++ e os mesmos cabeçalhos oficiais.'
  [[ "$(uname -m)" == x86_64 && "$(uname -s)" == Linux ]] || { echo 'Este build exige Linux x86_64.' >&2; exit 1; }
  mkdir -p "$plugin_dir/build/BMAirPassengers/lin_x64"
  g++ -std=c++17 -shared -fPIC -O2 -Wall -Wextra -fvisibility=hidden \
    -DLIN=1 -DAPL=0 -DIBM=0 -DXPLM200 -DXPLM210 -DXPLM300 -DXPLM301 -DXPLM303 -DXPLM400 -DXPLM411 -DXPLM420 -DXPLM430 -DXPLM440 \
    -I "$XPLANE_SDK/CHeaders/XPLM" "$plugin_dir/src/main.cpp" \
    -pthread -ldl -o "$plugin_dir/build/BMAirPassengers/lin_x64/BMAirPassengers.xpl"
  cp -a "$plugin_dir/assets" "$plugin_dir/build/BMAirPassengers/"
  cp -a "$plugin_dir/profiles" "$plugin_dir/build/BMAirPassengers/"
  cp "$plugin_dir/LICENSE.txt" "$plugin_dir/README.md" "$plugin_dir/build/BMAirPassengers/"
  bash "$plugin_dir/scripts/test-core.sh"
  bash "$plugin_dir/scripts/test-sha256.sh"
  bash "$plugin_dir/scripts/test-passenger-model.sh"
fi
bash "$plugin_dir/scripts/test-renderer-mocks.sh"
assets_dir="${BM_PASSENGER_ASSETS:-$plugin_dir/assets}"
[[ -f "$assets_dir/seated-passenger.obj" && -f "$assets_dir/LICENSE.txt" ]] || { echo 'Pasta de modelo incompleta.' >&2; exit 1; }
python3 - "$assets_dir" "$plugin_dir/build/BMAirPassengers/assets" <<'PY'
from pathlib import Path
import sys
if Path(sys.argv[1]).resolve()==Path(sys.argv[2]).resolve(): raise SystemExit('Escolha uma pasta de modelo de origem fora da saída do build.')
PY
rm -rf -- "$plugin_dir/build/BMAirPassengers/assets"
cp -a -- "$assets_dir" "$plugin_dir/build/BMAirPassengers/assets"
python3 - "$plugin_dir/build/BMAirPassengers/lin_x64/BMAirPassengers.xpl" <<'PY'
import subprocess,sys
output=subprocess.check_output(['nm','-D',sys.argv[1]],text=True)
for name in ['XPluginStart','XPluginStop','XPluginEnable','XPluginDisable','XPluginReceiveMessage']:
    if not any(line.split()[-2:]==['T',name] for line in output.splitlines()): raise SystemExit('Export SDK ausente: '+name)
print('Cinco entradas do plugin exportadas pelo modulo ELF.')
PY
tar -C "$plugin_dir/build" -czf "$plugin_dir/build/BMAirPassengers-linux-x86_64.tar.gz" BMAirPassengers
echo "Pacote preparado em $plugin_dir/build/BMAirPassengers-linux-x86_64.tar.gz. Nada foi instalado no X-Plane."
