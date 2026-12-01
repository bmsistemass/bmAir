#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 2 ]] || [[ "$2" != --install && "$2" != --update ]]; then
  echo 'Uso: bash missions-plugin/scripts/install.sh "/caminho/X-Plane 12" --install|--update' >&2; exit 1
fi
panel_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
if pgrep -x X-Plane-x86_64 >/dev/null; then
  echo 'Feche o X-Plane antes de instalar ou atualizar o plugin.' >&2; exit 1
fi
sim_root="$(cd -- "$1" && pwd)"
package_dir="$panel_dir/build/BMAirMissions"
[[ -f "$sim_root/X-Plane-x86_64" && -d "$sim_root/Resources/plugins" ]] || { echo 'Raiz do X-Plane Linux invalida.' >&2; exit 1; }
[[ -f "$package_dir/ui/offline.html" && -f "$package_dir/BM-AIR-MISSIONS.txt" ]] || { echo 'Pacote incompleto. Compile primeiro.' >&2; exit 1; }
python3 - "$package_dir/lin_x64/BMAirMissions.xpl" "$sim_root/Resources/plugins/XPLM_64.so" <<'PY'
import struct, subprocess, sys
from pathlib import Path
h=Path(sys.argv[1]).read_bytes()[:20]
if len(h)<20 or h[:6]!=b'\x7fELF\x02\x01' or struct.unpack_from('<HH',h,16)!=(3,62):
    raise SystemExit('Compile o modulo Linux x86_64 com npm run prepare:missions primeiro.')
symbols={line.split()[-1] for line in subprocess.check_output(['nm','-D','--defined-only',sys.argv[2]],text=True).splitlines() if line.split()}
required={'XPLMWindowSetURL','XPLMWindowAddBrowserFunction','XPLMReturnString'}
if not required <= symbols: raise SystemExit('X-Plane sem navegador integrado. Este plugin requer X-Plane 12.4.4+/SDK runtime 4.4.')
PY
destination="$sim_root/Resources/plugins/BMAirMissions"
if [[ "$2" == --update ]]; then
  [[ ! -L "$destination" && -f "$destination/BM-AIR-MISSIONS.txt" && "$(< "$destination/BM-AIR-MISSIONS.txt")" == 'local.bmair.missions.v1' ]] || { echo 'Atualizacao exige uma instalacao BM Air identificada.' >&2; exit 1; }
  backup_root="$sim_root/Output/BMAirMissions-backups"
  mkdir -p -- "$backup_root"
  backup_dir="$(mktemp -d "$backup_root/update.XXXXXX")"
  staging="$(mktemp -d "$sim_root/Resources/plugins/.BMAirMissions-update.XXXXXX")"
  trap 'rm -rf -- "$staging"' EXIT
  cp -a -- "$package_dir/." "$staging/"
  [[ ! -e "$destination/backend-port.txt" ]] || cp -a -- "$destination/backend-port.txt" "$staging/"
  mv -- "$destination" "$backup_dir/BMAirMissions"
  if ! mv -- "$staging" "$destination"; then
    mv -- "$backup_dir/BMAirMissions" "$destination"
    echo 'Falha na atualizacao; instalacao anterior restaurada.' >&2; exit 1
  fi
  echo "Plugin atualizado. Copia anterior: $backup_dir/BMAirMissions"
  exit 0
fi
[[ ! -e "$destination" ]] || { echo 'BMAirMissions ja existe; use --update.' >&2; exit 1; }
cp -a -- "$package_dir" "$destination"
echo "Instalado em $destination. Use Plugins > BM Air - Missoes."
