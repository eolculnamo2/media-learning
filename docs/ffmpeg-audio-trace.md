# FFmpeg 9.1 audio trace fixtures

The fixture uses an audio-only MP4 with stereo AAC-LC to isolate the audio path of the requested command. The command uses automatic stream selection. The captured run used `ffmpeg` and `ffprobe` reporting `n9.1`, built with GCC 16 on Linux x86-64. FFmpeg reported libavutil 61.19.100, libavcodec 63.24.100 and libavformat 63.16.100. Packet sizes are from this build and signal.

```sh
ffmpeg -hide_banner -loglevel error -f lavfi -i 'aevalsrc=0.25*sin(2*PI*440*t)|0.125*sin(2*PI*660*t):s=44100:d=0.16:c=stereo' -c:a aac -b:a 128k input.mp4
ffmpeg -i input.mp4 -af volume=0.5 -ar 48000 -c:a aac output.m4a
ffmpeg -hide_banner -loglevel verbose -debug_ts -i input.mp4 -af volume=0.5 -ar 48000 -c:a aac debug.m4a
ffmpeg -hide_banner -loglevel verbose -debug_ts -i input.mp4 -af volume=0.5 -ar 44100 -c:a aac match.m4a

for file in input.mp4 output.m4a; do
  ffprobe -v error -select_streams a:0 -show_streams -show_format -show_data -of json "$file"
  ffprobe -v error -select_streams a:0 -show_packets -of json "$file"
  ffprobe -v error -select_streams a:0 -show_frames -of json "$file"
  ffprobe -loglevel trace -i "$file"
done
```

The page's [probe data](../src/components/audio/ffmpegAudioProbeData.ts) transcribes stream and file metadata, all audio packets and decoded frames. A zero in the skip/discard columns means either a zero-valued entry or no Skip Samples side data on that packet.

| Observation | Input | Output |
| --- | --- | --- |
| Audio configuration | AAC-LC, stereo, 44,100 Hz | AAC-LC, stereo, 48,000 Hz |
| Track time base | 1/44100 s/tick | 1/48000 s/tick |
| `stts` entries | 8 samples × 1,024 ticks | 9 samples × 1,024 ticks |
| Edit media start and track-grid span | 1,024 and 7,056 ticks | 1,024 and 7,680 ticks |
| First packet PTS and front skip | −1,024 ticks and 1,024 frames | −1,024 ticks and 1,024 frames |
| Last packet PTS and tail discard | 6,144 ticks and 112 frames | 7,168 ticks and 512 frames |
| Last decoded frame | 912 frames | 512 frames |
| Presentation duration | 0.160000 s | 0.160000 s |

Selected verbose observations from the 48 kHz run with pointer values omitted.

```text
auto-inserting filter 'auto_aresample_0' between the filter 'Parsed_volume_0' and the filter 'format_out_#0:0'
ch:2 chl:stereo fmt:fltp r:44100Hz -> ch:2 chl:stereo fmt:fltp r:48000Hz
precision:float volume:0.500000 volume_dB:-6.020600
filter_raw PTS at 1/48000: 0 1098 2212 3327 4441 5556 6670 7663
encoder input PTS at 1/48000: 0 1024 2048 3072 4096 5120 6144 7168
Input stream: 8 packets read (3280 bytes); 7 frames decoded; 0 decode errors (7056 samples)
Output stream: 8 frames encoded (7680 samples); 9 packets muxed (2766 bytes)
```

The last encoder packet logged PTS/DTS 7,168, duration 512 and size 153 bytes. With edit-list support in use, the MOV muxer expands the coded sample duration when skip/discard side data accompanies a fixed-size AAC packet and keeps the presentation end separately. The demuxed packet reports duration 1,024, with a 512-frame discard ending presentation at tick 7,680. The alternate 44.1 kHz run has no inserted converter. Its sink PTS are 0, 1,024, 2,048, 3,072, 4,096, 5,120 and 6,144 at 1/44100. It logged 7,056 samples encoded across seven input frames and eight packets muxed. [FFmpeg n9.1 MOV muxer](https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavformat/movenc.c#L7497-L7543)

The chapter's source links use the [FFmpeg n9.1 tag](https://github.com/FFmpeg/FFmpeg/tree/n9.1). The source reviewed was the [9.1 release archive](https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz), SHA-256 `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433`. The [existing data structure explorer](ffmpeg-internals.md) uses FFmpeg 9.0.2.
