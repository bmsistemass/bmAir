#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
download_dir="$plugin_dir/downloads/innerscene-seated"
mkdir -p "$download_dir"
model="$download_dir/rest-seated-open.glb"
[[ ! -e "$model" ]] || { echo "Modelo já existe: $model. Não será sobrescrito."; exit 0; }
trap 'rm -f -- "$download_dir/model.partial"' EXIT
# Creator's download URL, reached from its CC0 asset page; not an executable.
curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 120 \
  'https://www.innerscene.com/api/library/seated-with-open-posture-3d-person-resting-f87d1c8d/download' \
  --output "$download_dir/model.partial"
python3 - "$download_dir/model.partial" <<'PY'
from pathlib import Path
import struct,sys
p=Path(sys.argv[1]);h=p.read_bytes()[:12]
if len(h)!=12 or struct.unpack('<4sII',h)!=(b'glTF',2,p.stat().st_size): raise SystemExit('Download não é GLB 2 válido; nenhum ativo foi substituído.')
PY
mv -- "$download_dir/model.partial" "$model"
python3 - "$model" <<'PY'
from pathlib import Path
import hashlib,json,sys
p=Path(sys.argv[1]);meta={'author':'Innerscene, adapted from MakeHuman CC0 assets','license':'CC0-1.0','source':'https://www.innerscene.com/tools/library/3d-parts/seated-with-open-posture-3d-person-resting-f87d1c8d','sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'status':'downloaded, not positioned or visually validated in X-Plane'}
p.with_suffix('.source.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2))
PY
echo "GLB salvo em $model. Inspecione, defina o quadril e converta para uma pasta nova; o modelo atual foi preservado."
