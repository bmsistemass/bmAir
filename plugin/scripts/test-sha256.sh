#!/usr/bin/env bash
set -euo pipefail
plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
hash_binary="$(mktemp /tmp/bmair-sha256.XXXXXX)"
trap 'rm -f -- "$hash_binary"' EXIT
g++ -std=c++17 -O2 -Wall -Wextra -Werror -I "$plugin_dir/src" "$plugin_dir/tests/sha256_test.cpp" -o "$hash_binary"
"$hash_binary"
python3 - "$hash_binary" "$@" <<'PY'
import hashlib, pathlib, subprocess, sys, tempfile
with tempfile.TemporaryDirectory(prefix='bm-hash-') as temp:
    path=pathlib.Path(temp)/'binary.dat'
    # Include binary bytes and both padding boundaries, plus multiple read blocks.
    for size in [1,55,56,63,64,65,119,120,127,128,16383,16384,16385]:
        data=bytes(i%256 for i in range(size));path.write_bytes(data)
        assert subprocess.check_output([sys.argv[1],str(path)],text=True).strip()==hashlib.sha256(data).hexdigest(),size
    assert subprocess.check_output([sys.argv[1],str(path.parent/'missing')],text=True).strip()=='-'
for name in sys.argv[2:]:
    path=pathlib.Path(name)
    actual=subprocess.check_output([sys.argv[1],str(path)],text=True).strip()
    assert actual==hashlib.sha256(path.read_bytes()).hexdigest(),name
    print(f'Aircraft SHA-256 matched Python: {actual}')
print('SHA-256 matched Python for all binary block/padding boundaries.')
PY
