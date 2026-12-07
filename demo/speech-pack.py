"""Synthesize verbnet audio in a build environment, never in the browser."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import wave


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'outputs/HSK一级动词语义网络.json'
MODEL_ID = '2Noise/ChatTTS'
SAMPLE_RATE = 24000


def utterances():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    texts = set()
    for entry in data['entries']:
        texts.add(entry['display_word'])
        for sense in entry['senses']:
            texts.add(sense['example']['zh'])
            texts.update(pattern['zh'] for pattern in sense['patterns'])
    practice = (ROOT / 'demo/practice-content.js').read_text(encoding='utf-8')
    texts.update(re.findall(r"\baudio:'([^']+)'", practice))
    app = (ROOT / 'demo/app.js').read_text(encoding='utf-8')
    mood_lines = app.split('function petStatus(', 1)[1].split('function meter(', 1)[0]
    for expression in re.findall(r"\bline:\s*(.*?)\s*\}", mood_lines):
        texts.update(re.findall(r"'([^']+)'", expression))
    return sorted(texts, key=lambda text: (len(text), text))


def clip_filename(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest() + '.m4a'


def encode_clip(samples, target):
    import numpy as np

    samples = (np.clip(samples, -1, 1) * 32767).astype('<i2')
    with tempfile.TemporaryDirectory(dir=target.parent) as directory:
        raw = Path(directory) / 'speech.wav'
        encoded = Path(directory) / 'speech.m4a'
        with wave.open(str(raw), 'wb') as output:
            output.setnchannels(1)
            output.setsampwidth(2)
            output.setframerate(SAMPLE_RATE)
            output.writeframes(samples.tobytes())
        command = ['ffmpeg','-nostdin','-loglevel','error','-i',str(raw),'-c:a','aac','-b:a','40000','-movflags','+faststart',str(encoded)]
        subprocess.run(command, check=True)
        encoded.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--model-cache', type=Path, required=True)
    parser.add_argument('--limit', type=int, default=None, help='Generate this many missing clips for a smoke test.')
    parser.add_argument('--batch-size', type=int, default=6)
    parser.add_argument('--threads', type=int, default=4)
    args = parser.parse_args()
    if min(args.batch_size,args.threads) < 1 or (args.limit is not None and args.limit < 1):
        parser.error('Batch size, threads and limit must be positive.')
    if not shutil.which('ffmpeg'):
        parser.error('FFmpeg is required to encode AAC audio.')
    args.output.mkdir(parents=True, exist_ok=True)
    args.model_cache.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault('HF_HOME', str(args.model_cache.resolve()))
    os.environ.setdefault('TOKENIZERS_PARALLELISM', 'false')
    requested = utterances()
    index = {text:clip_filename(text) for text in requested}
    (args.output/'manifest.json').write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding='utf-8')
    pending = [text for text, filename in index.items() if not (args.output / filename).is_file()]
    pending = pending[:args.limit]
    print(f'{len(requested)} utterances requested; {len(pending)} to generate in this run.', flush=True)
    if not pending:
        return

    import ChatTTS
    from huggingface_hub import snapshot_download
    import numpy as np
    import torch

    torch.set_num_threads(args.threads)
    path = snapshot_download(MODEL_ID, allow_patterns=['*.yaml','*.json','*.safetensors'])
    chat = ChatTTS.Chat()
    if not chat.load(source='custom', custom_path=path, device=torch.device('cpu'), compile=False):
        raise RuntimeError('Could not load the ChatTTS model weights.')
    torch.manual_seed(2026)
    speaker = chat.sample_random_speaker()

    def infer(names, seed, minimum=0):
        texts = ['没有' if text == '没（有）' else text for text in names]
        texts = [text if text.endswith(('。','？','！','?','!','…')) else text + '。' for text in texts]
        params = ChatTTS.Chat.InferCodeParams(spk_emb=speaker, show_tqdm=False, manual_seed=seed, min_new_token=minimum, max_new_token=384)
        with torch.inference_mode():
            result = chat.infer(texts, lang='zh', skip_refine_text=True, split_text=False, params_infer_code=params)
        if len(result) != len(names):
            raise ValueError(f'ChatTTS returned {len(result)} waveforms for {len(names)} texts.')
        return [np.asarray(wav).reshape(-1) for wav in result]

    def usable(samples):
        return samples.size >= SAMPLE_RATE // 12 and np.isfinite(samples).all() and np.max(np.abs(samples)) >= 0.002

    for start in range(0,len(pending),args.batch_size):
        names = pending[start:start+args.batch_size]
        wavs = infer(names, 2026)
        for text, wav in zip(names,wavs):
            for seed in (2027,2028,2029):
                if usable(wav):
                    break
                print(f'Retrying short or silent utterance: {text!r}', flush=True)
                wav = infer([text],seed,minimum=16)[0]
            if not usable(wav):
                raise ValueError(f'ChatTTS did not produce usable audio for {text!r}.')
            encode_clip(wav,args.output/clip_filename(text))
        print(f'{start+len(names)}/{len(pending)} clips encoded',flush=True)


if __name__ == '__main__':
    main()
