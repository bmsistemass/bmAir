#!/usr/bin/env bash
set -euo pipefail
walk_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_root="${XPLANE_SDK:-$walk_dir/../plugin/vendor/xpsdk}"
test_dir="$(mktemp -d /tmp/bmair-walk-test.XXXXXX)"
trap 'rm -rf -- "$test_dir"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror "$walk_dir/tests/walker_test.cpp" -o "$test_dir/walker"
"$test_dir/walker"
g++ -std=c++17 -Wall -Wextra -Werror -DLIN=1 -DAPL=0 -DIBM=0 \
  -DXPLM200 -DXPLM210 -DXPLM300 -DXPLM301 -DXPLM303 \
  -I "$sdk_root/CHeaders/XPLM" "$walk_dir/tests/plugin_test.cpp" -o "$test_dir/plugin"
"$test_dir/plugin"
