#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 3 ]] || [[ "$3" != --install && "$3" != --update ]]; then
  echo 'Uso (com o X-Plane fechado): bash plugin/scripts/install.sh "/caminho/X-Plane 12" "/caminho/pacote/BMAirPassengers" --install|--update' >&2
  exit 1
fi
if pgrep -x X-Plane-x86_64 >/dev/null; then
  echo 'Feche o X-Plane antes de instalar ou atualizar o plugin.' >&2; exit 1
fi
sim_root="$(cd -- "$1" && pwd)"
package_dir="$(cd -- "$2" && pwd)"
[[ -f "$sim_root/X-Plane-x86_64" && -d "$sim_root/Resources/plugins" ]] || { echo 'Raiz do X-Plane Linux inválida.' >&2; exit 1; }
[[ -f "$package_dir/assets/seated-passenger.obj" && -f "$package_dir/profiles/c172-sp-1244.json" ]] || { echo 'Pacote de runtime incompleto.' >&2; exit 1; }
python3 - "$package_dir/lin_x64/BMAirPassengers.xpl" <<'PY'
import struct, sys
from pathlib import Path
p=Path(sys.argv[1]); h=p.read_bytes()[:20]
if len(h)<20 or h[:4]!=b'\x7fELF' or h[4:6]!=bytes([2,1]) or struct.unpack_from('<HH',h,16)!=(3,62):
    raise SystemExit('É necessário um módulo ELF x86_64 compilado com o SDK oficial; fontes/doubles não são instaláveis.')
PY
destination="$sim_root/Resources/plugins/BMAirPassengers"
if [[ "$3" == --update ]]; then
  [[ -f "$destination/BM-AIR-PASSENGERS.txt" ]] && [[ "$(< "$destination/BM-AIR-PASSENGERS.txt")" == 'local.bmair.passengers.v1' ]] || { echo 'Atualização exige instalação BM Air identificada pelo marcador do instalador.' >&2; exit 1; }
  [[ "$package_dir" != "$destination" && "$package_dir" != "$destination/"* ]] || { echo 'Escolha um pacote de origem fora do destino.' >&2; exit 1; }
  backup_root="$sim_root/Output/BMAirPassengers-backups"
  mkdir -p -- "$backup_root"
  backup_dir="$(mktemp -d "$backup_root/update.XXXXXX")"
  staging="$(mktemp -d "$sim_root/Resources/plugins/.BMAirPassengers-update.XXXXXX")"
  trap 'rm -rf -- "$staging"' EXIT
  cp -a -- "$package_dir/." "$staging/"
  for marker in proof.mode simple-model.mode; do
    [[ ! -e "$destination/$marker" ]] || cp -a -- "$destination/$marker" "$staging/"
  done
  printf '%s\n' 'local.bmair.passengers.v1' > "$staging/BM-AIR-PASSENGERS.txt"
  mv -- "$destination" "$backup_dir/BMAirPassengers"
  if ! mv -- "$staging" "$destination"; then
    mv -- "$backup_dir/BMAirPassengers" "$destination"
    echo 'Falha na atualização; instalação anterior restaurada.' >&2; exit 1
  fi
  echo "Plugin atualizado. Cópia anterior: $backup_dir/BMAirPassengers"
  echo 'Reabra o X-Plane e execute npm run check:3d; o Log.txt anterior não é atualizado pela instalação.'
  exit 0
fi
[[ ! -e "$destination" ]] || { echo 'Destino já existe. Use --update para atualizar com cópia de segurança.' >&2; exit 1; }
cp -a -- "$package_dir" "$destination"
printf '%s\n' 'local.bmair.passengers.v1' > "$destination/BM-AIR-PASSENGERS.txt"
echo "Plugin copiado para $destination. Nenhum ACF, peso, combustível ou firewall foi alterado."
