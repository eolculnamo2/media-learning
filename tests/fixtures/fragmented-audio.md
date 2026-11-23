# Fragmented AAC audio fixture

Generated with FFmpeg n9.1 using two synthetic mono tones. The file contains
tracks 1 and 2 at 48,000 and 44,100 media ticks per second and three movie
fragments. This is an ISO BMFF fixture. It is used to compare demux output.

```sh
ffmpeg -hide_banner -loglevel error \
  -f lavfi -i sine=frequency=440:sample_rate=48000 \
  -f lavfi -i sine=frequency=880:sample_rate=44100 \
  -t 0.25 -map 0:a -map 1:a -c:a aac -b:a 48k \
  -movflags empty_moov+default_base_moof+frag_keyframe -frag_duration 90000 \
  tests/fixtures/fragmented-audio.mp4

ffprobe -v error -show_entries \
  stream=index,id,codec_name,sample_rate,time_base:packet=stream_index,dts,pts,duration,size,pos \
  -of compact tests/fixtures/fragmented-audio.mp4
```

The fragment starts are byte 1208, 2290 and 3220. Each fragment contains both
tracks. Selected ffprobe n9.1 records:

| Track ID | DTS | PTS | Duration (ticks) | Position (B) | Size (B) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 1115 | 1448 | 130 |
| 1 | 1115 | 1115 | 1024 | 1578 | 75 |
| 2 | 0 | 0 | 1024 | 1904 | 153 |
| 1 | 5211 | 5211 | 1024 | 2506 | 80 |
| 2 | 4096 | 4096 | 1024 | 2902 | 83 |
| 1 | 12379 | 12379 | 736 | 3935 | 211 |
| 2 | 11264 | 11264 | 785 | 4454 | 190 |

The companion initialization covers bytes [0, 1208) of the whole-file fixture.
The separate media file covers [1208, 4644), omitting the optional terminal
mfra. Relative fragment offsets remain valid in the media file's own byte
coordinates. Subtract 1208 from ffprobe’s complete-file positions when checking
the separate media file.
