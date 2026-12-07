"""Synthesize verbnet audio in a build environment, never in the browser."""

import argparse
import hashlib
import json
import shutil
from pathlib import Path
import subprocess
import tempfile
import wave


from site_data import utterances, word_data

VOICE_ID = 3  # Kokoro v1.1-zh zf_001, Mandarin female.
SPEECH_SPEED = 0.84


def clip_filename(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest() + '.m4a'


def load_model(directory, threads):
    import sherpa_onnx

    voice_model = sherpa_onnx.OfflineTtsKokoroModelConfig(
        model=str(directory / 'model.int8.onnx'),
        voices=str(directory / 'voices.bin'),
        tokens=str(directory / 'tokens.txt'),
        data_dir=str(directory / 'espeak-ng-data'),
        lexicon=','.join(str(directory / name) for name in ('lexicon-us-en.txt', 'lexicon-zh.txt')),
    )
    config = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(kokoro=voice_model, num_threads=threads, provider='cpu'),
        rule_fsts=','.join(str(directory / f'{rule}-zh.fst') for rule in ('date', 'number', 'phone')),
    )
    if not config.validate():
        raise ValueError(f'Invalid Kokoro model directory: {directory}')
    return sherpa_onnx.OfflineTts(config)


def generate_clip(model, text, speed=SPEECH_SPEED):
    import numpy as np

    spoken = '没有' if text == '没（有）' else text
    if not spoken.endswith(('。', '？', '！', '?', '!', '…')):
        spoken += '。'
    audio = model.generate(text=spoken, sid=VOICE_ID, speed=speed)
    samples = np.asarray(audio.samples)
    if samples.size < audio.sample_rate // 8 or not np.isfinite(samples).all() or np.max(np.abs(samples)) < 0.002:
        raise ValueError(f'Kokoro did not produce usable audio for {text!r}.')
    return samples, audio.sample_rate


def encode_clip(samples, sample_rate, target):
    from imageio_ffmpeg import get_ffmpeg_exe
    import numpy as np

    pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2')
    with tempfile.TemporaryDirectory(dir=target.parent) as directory:
        raw = Path(directory) / 'speech.wav'
        encoded = Path(directory) / 'speech.m4a'
        with wave.open(str(raw), 'wb') as output:
            output.setnchannels(1)
            output.setsampwidth(2)
            output.setframerate(sample_rate)
            output.writeframes(pcm.tobytes())
        command = [get_ffmpeg_exe(), '-nostdin', '-loglevel', 'error', '-i', str(raw),
                   '-c:a', 'aac', '-b:a', '56000', '-movflags', '+faststart', str(encoded)]
        subprocess.run(command, check=True)
        encoded.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--model-dir', type=Path)
    parser.add_argument('--manifest-only', action='store_true')
    parser.add_argument('--shard-count', type=int, default=1)
    parser.add_argument('--shard-index', type=int, default=0)
    parser.add_argument('--artifact-output', type=Path)
    parser.add_argument('--limit', type=int, default=None, help='Generate this many missing clips for a smoke test.')
    parser.add_argument('--threads', type=int, default=4)
    args = parser.parse_args()
    if args.threads < 1 or (args.limit is not None and args.limit < 1):
        parser.error('Threads and limit must be positive.')
    if not 0 <= args.shard_index < args.shard_count:
        parser.error('Shard index must be between zero and shard count minus one.')
    if not args.manifest_only and args.model_dir is None:
        parser.error('--model-dir is required when generating audio.')
    if args.artifact_output and (args.limit is not None or args.manifest_only):
        parser.error('--artifact-output requires a complete audio shard.')

    args.output.mkdir(parents=True, exist_ok=True)
    requested = utterances(word_data()['entries'])
    index = {text: clip_filename(text) for text in requested}
    (args.output / 'manifest.json').write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding='utf-8')
    if args.manifest_only:
        return

    shard = requested[args.shard_index::args.shard_count]
    pending = [text for text in shard if not (args.output / index[text]).is_file()]
    pending = pending[:args.limit]
    print(f'{len(shard)} assigned utterances; {len(pending)} to generate in this run.', flush=True)
    if pending:
        model = load_model(args.model_dir, args.threads)
        for position, text in enumerate(pending, start=1):
            samples, sample_rate = generate_clip(model, text)
            encode_clip(samples, sample_rate, args.output / index[text])
            if position % 25 == 0 or position == len(pending):
                print(f'{position}/{len(pending)} clips encoded', flush=True)

    if args.artifact_output:
        args.artifact_output.mkdir(parents=True, exist_ok=True)
        for text in shard:
            filename = index[text]
            shutil.copyfile(args.output / filename, args.artifact_output / filename)


if __name__ == '__main__':
    main()
