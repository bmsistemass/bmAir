#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_dir="${XPLANE_SDK:-$plugin_dir/vendor/xpsdk}"
if [[ ! -f "$sdk_dir/CHeaders/XPLM/XPLMInstance.h" ]]; then
  [[ ! -e "$sdk_dir" ]] || { echo 'Destino do SDK já existe, mas não contém os cabeçalhos esperados.' >&2; exit 1; }
  command -v git >/dev/null || { echo 'git ausente; baixe o SDK oficial em https://github.com/X-Plane/xpsdk e defina XPLANE_SDK.' >&2; exit 1; }
  mkdir -p -- "$(dirname -- "$sdk_dir")"
  GIT_TERMINAL_PROMPT=0 git clone --depth 1 https://github.com/X-Plane/xpsdk.git "$sdk_dir"
fi
python3 - "$sdk_dir/CHeaders/XPLM/XPLMInstance.h" <<'PY'
from pathlib import Path
import sys
if 'XPLMCreateInstanceEx' not in Path(sys.argv[1]).read_text():
    raise SystemExit('SDK sem XPLMCreateInstanceEx. Este plugin exige os cabeçalhos oficiais 4.4 ou superiores.')
PY
XPLANE_SDK="$sdk_dir" bash "$plugin_dir/scripts/build.sh"
