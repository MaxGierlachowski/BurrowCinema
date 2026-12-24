#!/usr/bin/env bash
# Generates the test media the mock Jellyfin serves: a 60 s video (with and without audio),
# German subtitles, an MKV with DTS 5.1 and image subtitles (PGS) that Apple's player cannot play directly, HLS copies for the transcode path (TS, and fMP4 like Jellyfin's Apple streams) and a trickplay tile sheet.
set -euo pipefail
DIR=${MEDIA_DIR:-/tmp/bc-media}
SCRIPTS=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$DIR/hls" "$DIR/hls-fmp4"
cd "$DIR"
ff() { ffmpeg -hide_banner -loglevel error -y "$@"; }

# Colourful artwork, so the screenshots show posters and backdrops like a real library.
mkdir -p img
seed=0
for id in m0 m1 m2 m3 m4 m5 m6 s0 s0-1 e1 e2 e3; do
  seed=$((seed + 7))
  case $id in e*) primary=640x360 ;; *) primary=400x600 ;; esac
  [ -s "img/$id-Primary.jpg" ] || ff -f lavfi -i "gradients=s=$primary:n=3:seed=$seed:speed=0" -frames:v 1 -q:v 4 "img/$id-Primary.jpg"
  [ -s "img/$id-Backdrop.jpg" ] || ff -f lavfi -i "gradients=s=1280x720:n=4:seed=$((seed + 100)):speed=0" -frames:v 1 -q:v 4 "img/$id-Backdrop.jpg"
done
# A title logo with transparency, larger than shown, like the ones Jellyfin serves for real series.
[ -s img/s0-Logo.png ] || ff -f lavfi -i "color=c=black@0:s=800x240,format=rgba,drawbox=x=20:y=60:w=760:h=120:color=0xF5E6C8@1:t=fill:replace=1" -frames:v 1 img/s0-Logo.png

[ -s test.mp4 ] && [ -s test.mkv ] && [ -s hls/index.m3u8 ] && [ -s hls-fmp4/index.m3u8 ] && [ -s test.avi ] && exit 0

video=(-f lavfi -i "testsrc2=size=640x360:rate=25:duration=60")
h264=(-c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 50 -keyint_min 50 -sc_threshold 0 -b:v 600k)

ff "${video[@]}" -f lavfi -i "sine=frequency=440:duration=60" "${h264[@]}" -c:a aac -b:a 96k -ac 2 -movflags +faststart test.mp4
ff "${video[@]}" "${h264[@]}" -an -movflags +faststart test-noaudio.mp4
# XviD style AVI (MPEG 4 Part 2 with MP3): only mpv plays it on the device.
ff "${video[@]}" -f lavfi -i "sine=frequency=440:duration=60" -c:v mpeg4 -vtag XVID -q:v 5 -c:a libmp3lame -b:a 96k -ac 2 test.avi
ff -i test.mp4 -c copy -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_filename hls/seg%d.ts hls/index.m3u8
# Like a Blu-ray remux: DTS 5.1 and PGS (make-pgs.py; ffmpeg has no PGS encoder) in Matroska.
python3 "$SCRIPTS/make-pgs.py" test.sup 640 360
ff -i test.mp4 -f lavfi -i "sine=frequency=440:duration=60" -i test.sup -map 0:v -map 1:a -map 2:s -c:v copy \
  -c:a dca -strict -2 -ac 6 -ar 48000 -b:a 768k -c:s copy -metadata:s:a:0 language=ger -metadata:s:s:0 language=ger test.mkv
ff -i test.mp4 -c copy -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_type fmp4 -hls_fmp4_init_filename init.mp4 \
  -hls_segment_filename hls-fmp4/seg%d.m4s hls-fmp4/index.m3u8
ff -i test.mp4 -vf "fps=1/10,scale=320:180,tile=10x10" -frames:v 1 -q:v 5 trickplay-0.jpg

cat > test.srt <<'EOF'
1
00:00:01,000 --> 00:00:06,000
Willkommen im Kino.

2
00:00:08,000 --> 00:00:14,000
Das ist ein Testuntertitel.

3
00:00:20,000 --> 00:00:26,000
Viel Spaß beim Zuschauen.
EOF

ls -l "$DIR" "$DIR/hls" | head -30
