#!/bin/bash
# Сборка public/sfx из паков Kenney (CC0, kenney.nl): Interface Sounds, UI Audio, Casino Audio, RPG Audio, Impact Sounds.
# Распакуйте их в scripts/.cache/kenney/{interface-sounds,ui-audio,casino-audio,rpg-audio,impact-sounds} (или укажите SFX_SRC).
# Каждый звук: моно 44.1k, пик -1 dBFS; короткие — WAV, остальные — MP3 96k. Нужен ffmpeg.
set -e
S=${SFX_SRC:-scripts/.cache/kenney}; I=$S/interface-sounds/Audio; U=$S/ui-audio/Audio; C=$S/casino-audio/Audio; R=$S/rpg-audio/Audio; M=$S/impact-sounds/Audio
cd "$(dirname "$0")/.."; OUT=public/sfx; mkdir -p $OUT; rm -f $OUT/*.wav $OUT/*.mp3
TMP=$(mktemp -d)
# mix NAME "file:delay_ms:vol:rate" ...
mix() {
  name=$1; shift; args=(); fl=""; n=0
  for spec in "$@"; do
    IFS=: read -r f d v r <<<"$spec"; args+=(-i "$f")
    fl+="[$n:a]aformat=sample_rates=44100:channel_layouts=mono,asetrate=$(awk "BEGIN{print int(44100*${r:-1})}"),aresample=44100,volume=${v:-1},adelay=${d:-0}:all=1[a$n];"
    n=$((n+1))
  done
  ins=""; for ((k=0;k<n;k++)); do ins+="[a$k]"; done
  fl+="${ins}amix=inputs=$n:normalize=0:duration=longest,silenceremove=start_periods=1:start_threshold=-60dB,areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse[m]"
  ffmpeg -v error -y "${args[@]}" -filter_complex "$fl" -map "[m]" -ac 1 -ar 44100 $TMP/$name.wav
  pk=$(ffmpeg -hide_banner -i $TMP/$name.wav -af volumedetect -f null - 2>&1 | awk '/max_volume/{print $5}')
  g=$(awk "BEGIN{print -1-($pk)}")
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $TMP/$name.wav)
  if awk "BEGIN{exit !($dur<0.15)}"; then
    ffmpeg -v error -y -i $TMP/$name.wav -af "volume=${g}dB,afade=t=out:st=$(awk "BEGIN{print $dur-0.005}"):d=0.005" -c:a pcm_s16le $OUT/$name.wav
  else
    ffmpeg -v error -y -i $TMP/$name.wav -af "volume=${g}dB,afade=t=out:st=$(awk "BEGIN{print $dur*0.85}"):d=$(awk "BEGIN{print $dur*0.15}")" -c:a libmp3lame -b:a 96k $OUT/$name.mp3
  fi
}
mix tick   "$I/tick_002.ogg"
mix click  "$U/click2.ogg"
mix hover  "$U/rollover2.ogg"
mix open   "$R/metalLatch.ogg" "$C/card-slide-2.ogg:60:0.6"
mix whoosh "$C/card-slide-1.ogg"
mix coin   "$C/chips-stack-1.ogg"
mix win1   "$I/confirmation_001.ogg"
mix win2   "$I/confirmation_004.ogg" "$C/chips-handle-1.ogg:120:0.5"
mix win3   "$M/impactBell_heavy_000.ogg:0:0.45:1.25" "$I/maximize_006.ogg" "$I/confirmation_004.ogg:220:0.8"
mix lose   "$I/minimize_003.ogg" "$M/impactSoft_heavy_000.ogg:40:0.7"
mix alarm  "$M/impactPunch_heavy_000.ogg" "$M/impactBell_heavy_001.ogg:0:0.6:0.75" "$I/question_001.ogg:260:0.45"
mix stamp  "$M/impactMetal_heavy_000.ogg" "$M/impactPlank_medium_000.ogg:0:0.8"
mix gold   "$M/impactBell_heavy_000.ogg:0:0.7:1.25" "$I/confirmation_002.ogg:60:0.6" "$C/chips-handle-1.ogg:200:0.5"
rm -rf $TMP
cat > $OUT/CREDITS.txt <<'T'
Sound effects: Kenney (www.kenney.nl) — Interface Sounds, UI Audio, Casino Audio,
RPG Audio, Impact Sounds. License: CC0 1.0 (public domain).
Files are trimmed/mixed/normalized versions of the originals.
T
du -sh $OUT
ffmpeg -v error -y -i $OUT/alarm.mp3 -af "atrim=0:1.4,afade=t=out:st=0.9:d=0.5" -c:a libmp3lame -b:a 96k /tmp/a.mp3 && mv /tmp/a.mp3 $OUT/alarm.mp3
