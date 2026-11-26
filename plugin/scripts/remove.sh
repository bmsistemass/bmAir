#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 2 || "$2" != --remove ]]; then
  echo 'Uso (com o X-Plane fechado): bash plugin/scripts/remove.sh "/caminho/X-Plane 12" --remove' >&2
  exit 1
fi
sim_root="$(cd -- "$1" && pwd)"
[[ -f "$sim_root/X-Plane-x86_64" ]] || { echo 'Raiz do X-Plane Linux inválida.' >&2; exit 1; }
destination="$sim_root/Resources/plugins/BMAirPassengers"
[[ -f "$destination/BM-AIR-PASSENGERS.txt" ]] || { echo 'Marcador da instalação não encontrado; confira a remoção manual no README.' >&2; exit 1; }
[[ "$(cat -- "$destination/BM-AIR-PASSENGERS.txt")" == 'local.bmair.passengers.v1' ]] || { echo 'Marcador inválido.' >&2; exit 1; }
rm -rf -- "$destination"
echo 'Plugin BM Air removido. Bancos e aeronave preservados.'
