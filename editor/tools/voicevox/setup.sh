#!/usr/bin/env bash
# つなぐ：VOICEVOX CORE（ずんだもん等の音声合成）を無料で入れる。Linux / macOS 用。
#
#   bash editor/tools/voicevox/setup.sh --accept-terms                 # 0.vvm（四国めたん・ずんだもん・春日部つむぎ・雨晴はう）
#   bash editor/tools/voicevox/setup.sh --accept-terms --models "0 5"  # ささやき声（5.vvm）なども
#   bash editor/tools/voicevox/setup.sh --accept-terms --models all    # トーク用の全モデル（約 1.5GB）
#
# 入れる場所：環境変数 TSUNAGU_VOICEVOX_DIR（なければ ~/.cache/tsunagu/voicevox）。リポジトリの外。
# ダウンロード元はすべて GitHub のリリース（VOICEVOX/voicevox_core・onnxruntime-builder・voicevox_vvm、r9y9/open_jtalk）。
# 声とスタイル ID の対応は入れたあと `python vvcore.py --list` か、$DIR/README.txt の表で確認できる。
#
# 音声モデルには利用規約があります（$DIR/TERMS.txt）。作った音声を使うときは「VOICEVOX:キャラクター名」のクレジットが必要です
# （つなぐの書き出しは自動でクレジットを入れます）。--accept-terms は規約に同意したという意味です。
set -euo pipefail

CORE_VERSION=0.17.1
ORT_VERSION=1.17.3
DIR="${TSUNAGU_VOICEVOX_DIR:-$HOME/.cache/tsunagu/voicevox}"
MODELS="0"
ACCEPT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --accept-terms) ACCEPT=1 ;;
    --models) MODELS="$2"; shift ;;
    --dir) DIR="$2"; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "知らないオプション: $1" >&2; exit 2 ;;
  esac
  shift
done

GH=https://github.com
dl() { # URL 保存先
  if [ -s "$2" ]; then return 0; fi
  echo "  ダウンロード: $(basename "$2")"
  curl -fL --retry 4 --retry-delay 3 -sS -o "$2.part" "$1" && mv "$2.part" "$2"
}

mkdir -p "$DIR/models" "$DIR/dict" "$DIR/onnxruntime"
dl "$GH/VOICEVOX/voicevox_vvm/releases/latest/download/TERMS.txt" "$DIR/TERMS.txt"
dl "$GH/VOICEVOX/voicevox_vvm/releases/latest/download/README.txt" "$DIR/README.txt"
if [ "$ACCEPT" != 1 ]; then
  sed -n '1,30p' "$DIR/TERMS.txt"
  echo
  echo "音声モデルの利用規約（全文: $DIR/TERMS.txt）に同意する場合は --accept-terms を付けて実行してください。" >&2
  exit 1
fi

# OS と CPU
os=$(uname -s); arch=$(uname -m)
case "$os-$arch" in
  Linux-x86_64)  WHEEL=manylinux_2_34_x86_64; ORT=linux-x64 ;;
  Linux-aarch64|Linux-arm64) WHEEL=manylinux_2_34_aarch64; ORT=linux-arm64 ;;
  Darwin-arm64)  WHEEL=macosx_11_0_arm64; ORT=osx-arm64 ;;
  Darwin-x86_64) WHEEL=macosx_10_12_x86_64; ORT=osx-x86_64 ;;
  *) echo "この OS（$os $arch）には対応していません。VOICEVOX アプリを起動して VOICEVOX_URL で使ってください" >&2; exit 1 ;;
esac

echo "VOICEVOX CORE $CORE_VERSION を $DIR に入れます"
WHL="voicevox_core-$CORE_VERSION-cp310-abi3-$WHEEL.whl"
dl "$GH/VOICEVOX/voicevox_core/releases/download/$CORE_VERSION/$WHL" "$DIR/$WHL"
if [ ! -d "$DIR/onnxruntime/voicevox_onnxruntime-$ORT-$ORT_VERSION" ]; then
  dl "$GH/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-$ORT_VERSION/voicevox_onnxruntime-$ORT-$ORT_VERSION.tgz" "$DIR/ort.tgz"
  tar xzf "$DIR/ort.tgz" -C "$DIR/onnxruntime" && rm -f "$DIR/ort.tgz"
fi
if [ ! -f "$DIR/dict/open_jtalk_dic_utf_8-1.11/sys.dic" ]; then
  dl "$GH/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz" "$DIR/dict.tgz"
  tar xzf "$DIR/dict.tgz" -C "$DIR/dict" && rm -f "$DIR/dict.tgz"
fi

# 音声モデル（"0 5" / "0.vvm,5.vvm" / all）
if [ "$MODELS" = all ]; then
  MODELS=$(grep -oE '^\| [0-9]+\.vvm' "$DIR/README.txt" | grep -oE '[0-9]+' | sort -un | tr '\n' ' ')
fi
for m in $(echo "$MODELS" | tr ',' ' '); do
  m="${m%.vvm}"
  dl "$GH/VOICEVOX/voicevox_vvm/releases/latest/download/$m.vvm" "$DIR/models/$m.vvm"
done

# Python（3.10 以上）に VOICEVOX CORE を入れる
PY=${PYTHON:-python3}
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || { echo "Python 3.10 以上が必要です" >&2; exit 1; }
if [ ! -x "$DIR/venv/bin/python" ]; then
  if ! "$PY" -m venv "$DIR/venv" 2>/dev/null; then
    rm -rf "$DIR/venv"
    echo "  venv が使えないので $DIR/py に入れます"
  fi
fi
if [ -x "$DIR/venv/bin/python" ]; then
  "$DIR/venv/bin/python" -m pip install -q --disable-pip-version-check "$DIR/$WHL"
else
  "$PY" -m pip install -q --disable-pip-version-check --target "$DIR/py" "$DIR/$WHL"
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -x "$DIR/venv/bin/python" ]; then RUN="$DIR/venv/bin/python"; else RUN="env PYTHONPATH=$DIR/py $PY"; fi
echo
echo "入っている声（スタイル ID）:"
TSUNAGU_VOICEVOX_DIR="$DIR" $RUN "$HERE/vvcore.py" --list
echo
echo "準備ができました。セリフ入りのプロジェクトは editor/tools/render.mjs がこの VOICEVOX を自動で使います。"
