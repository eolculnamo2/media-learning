# AAC-LC fixture

FFmpeg and ffprobe version n9.1 on the fixture generation host. The source is a 997 Hz sine wave generated for this test.

```sh
ffmpeg -v error -f lavfi -i sine=frequency=997:sample_rate=48000:duration=0.05 -ac 2 -c:a aac -profile:a aac_low -b:a 96k -y /tmp/audio-task11.m4a
ffmpeg -v error -i /tmp/audio-task11.m4a -c:a copy -f adts -y tests/fixtures/aac-lc-48k.aac
ffprobe -v error -show_entries 'stream=profile,sample_rate,channels,time_base:packet=pos,size,pts,duration' -of compact tests/fixtures/aac-lc-48k.aac
ffprobe -v error -show_packets -show_entries packet=pos,size,duration,pts,side_data_list -show_streams -show_data -of json /tmp/audio-task11.m4a
```

The ADTS fixture is 348 bytes. Its first seven bytes are `FF F1 4C 80 14 5F FC`.

```text
packet|pts=0|duration=602112|size=162|pos=0
packet|pts=602112|duration=602112|size=73|pos=162
packet|pts=1204224|duration=602112|size=99|pos=235
packet|pts=1806336|duration=602112|size=14|pos=334
stream|profile=LC|sample_rate=48000|channels=2|time_base=1/28224000
```

The MP4 stream reported LC, stereo, 48,000 Hz, four packets, time base 1/48,000, duration 2,400 ticks and ASC extradata `11 90 56 E5 00`. Every packet had duration 1,024 ticks. Packet PTS values were −1,024, 0, 1,024 and 2,048, with payload sizes 155, 66, 92 and 7 bytes. ffprobe reported 1,024 samples to skip on the first packet and 672 samples of discard padding on the last. Decoding the MP4 to interleaved stereo 16-bit PCM emitted 9,600 bytes (2,400 sample frames). Decoding the ADTS file with the same command emitted 16,384 bytes (4,096 sample frames).

The RFC 6416 ASC examples in the tests use a separate primary source. They extract 25 bits starting at bit offset 15 of the published version-0 StreamMuxConfig in §§7.4.1.5 and 7.4.1.7. Those bits start with AOT 5 and AOT 29 respectively, and have a 24 kHz LC core and 48 kHz extension rate. The remaining bits in each last byte of the extracted example are zero padding.
