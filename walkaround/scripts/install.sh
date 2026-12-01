#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 2 ]] || [[ "$2" != --install && "$2" != --update ]]; then
  echo 'Uso: bash walkaround/scripts/install.sh "/caminho/X-Plane 12" --install|--update' >&2; exit 1
fi
walk_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
if pgrep -x X-Plane-x86_64 >/dev/null; then
  echo 'Feche o X-Plane antes de instalar o plugin.' >&2; exit 1
fi
sim_root="$(cd -- "$1" && pwd)"
package_dir="$walk_dir/build/BMAirWalkaround"
[[ -f "$sim_root/X-Plane-x86_64" && -d "$sim_root/Resources/plugins" ]] || { echo 'Raiz do X-Plane Linux invalida.' >&2; exit 1; }
destination="$sim_root/Resources/plugins/BMAirWalkaround"
python3 - "$package_dir/lin_x64/BMAirWalkaround.xpl" <<'PY'
import struct, sys
from pathlib import Path
h=Path(sys.argv[1]).read_bytes()[:20]
if len(h)<20 or h[:6]!=b'\x7fELF\x02\x01' or struct.unpack_from('<HH',h,16)!=(3,62):
    raise SystemExit('Compile o modulo Linux x86_64 com npm run prepare:walkaround primeiro.')
PY
if [[ "$2" == --update ]]; then
  [[ ! -L "$destination" && -f "$destination/BM-AIR-WALKAROUND.txt" && "$(< "$destination/BM-AIR-WALKAROUND.txt")" == 'local.bmair.walkaround.v1' ]] || { echo 'Atualizacao exige uma instalacao BM Air identificada pelo marcador.' >&2; exit 1; }
  backup_root="$sim_root/Output/BMAirWalkaround-backups"
  mkdir -p -- "$backup_root"
  backup_dir="$(mktemp -d "$backup_root/update.XXXXXX")"
  staging="$(mktemp -d "$sim_root/Resources/plugins/.BMAirWalkaround-update.XXXXXX")"
  trap 'rm -rf -- "$staging"' EXIT
  cp -a -- "$package_dir/." "$staging/"
  mv -- "$destination" "$backup_dir/BMAirWalkaround"
  if ! mv -- "$staging" "$destination"; then
    mv -- "$backup_dir/BMAirWalkaround" "$destination"
    echo 'Falha na atualizacao; instalacao anterior restaurada.' >&2; exit 1
  fi
  echo "Plugin atualizado. Copia anterior: $backup_dir/BMAirWalkaround"
  exit 0
fi
[[ ! -e "$destination" ]] || { echo 'BMAirWalkaround ja existe; use --update para atualizar com copia de seguranca.' >&2; exit 1; }
cp -a -- "$package_dir" "$destination"
echo "Instalado em $sim_root/Resources/plugins/BMAirWalkaround. Abra o X-Plane e use Plugins > BM Air - Caminhada."
