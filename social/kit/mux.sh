#!/bin/sh
# kit/mux.sh <id>: media/<id>-silent.mp4 + audio/<id>.mp3 -> media/bitechez-<id>.mp4 (loudness -14 LUFS)
set -e; cd "$(dirname "$0")/.."
ffmpeg -loglevel error -y -i media/$1-silent.mp4 -i audio/$1.mp3 -filter_complex "[1:a]adelay=150|150,loudnorm=I=-14:TP=-1.5:LRA=11,apad[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k -ar 48000 -shortest -movflags +faststart media/bitechez-$1.mp4
rm media/$1-silent.mp4
