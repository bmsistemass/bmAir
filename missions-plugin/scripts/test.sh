#!/usr/bin/env bash
set -euo pipefail
panel_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
sdk_root="${XPLANE_SDK:-$panel_dir/../plugin/vendor/xpsdk}"
test_dir="$(mktemp -d /tmp/bmair-missions-test.XXXXXX)"
trap 'rm -rf -- "$test_dir"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror "$panel_dir/tests/config_test.cpp" -o "$test_dir/config"
"$test_dir/config"
g++ -std=c++17 -Wall -Wextra -Werror -DLIN=1 -DAPL=0 -DIBM=0 \
  -DXPLM200 -DXPLM210 -DXPLM300 -DXPLM301 -DXPLM303 -DXPLM400 -DXPLM411 -DXPLM420 -DXPLM430 -DXPLM440 \
  -I "$sdk_root/CHeaders/XPLM" "$panel_dir/tests/plugin_test.cpp" -o "$test_dir/plugin"
"$test_dir/plugin" "$panel_dir"
