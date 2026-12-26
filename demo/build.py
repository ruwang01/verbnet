import base64
import argparse
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile

from word_audio import add_word_audio
from site_data import PRACTICE_FILES, utterances, word_data


project = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser()
parser.add_argument('--audio-pack', type=Path)
parser.add_argument('--require-complete-audio', action='store_true')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
source = project / 'demo'
output = project / 'outputs'
words = word_data()
payload = json.dumps(words, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')


def embedded_image(name, content_type):
    asset = source / name
    if not asset.is_file():
        return None
    image = base64.b64encode(asset.read_bytes()).decode('ascii')
    return f'data:{content_type};base64,{image}'


assets = {
    'puppy': embedded_image('puppy-mascot.webp', 'image/webp'),
    'puppyRest': embedded_image('puppy-rest.webp', 'image/webp'),
    'puppyStanding': embedded_image('puppy-standing.webp', 'image/webp'),
    'puppySmile': embedded_image('puppy-smile.webp', 'image/webp'),
    'puppySide': embedded_image('puppy-side.webp', 'image/webp'),
    'puppyRoll': embedded_image('puppy-roll.webp', 'image/webp'),
    'puppyOrbit': embedded_image('puppy-orbit.webp', 'image/webp'),
    'collegeLogo': embedded_image('bnu-college-logo.png', 'image/png'),
}


def embedded_audio(data, mime):
    return f'data:{mime};base64,' + base64.b64encode(data).decode('ascii')


def packaged_audio(pack):
    audio = {}
    formats = {'.m4a': 'audio/mp4', '.mp3': 'audio/mpeg'}
    with ZipFile(pack) as archive:
        index = json.loads(archive.read('manifest.json'))['clips']
        for text, clip in index.items():
            data = archive.read(clip['file'])
            if sha256(data).hexdigest() != clip['sha256']:
                raise ValueError(f'Audio checksum mismatch for {text!r}.')
            audio[text] = embedded_audio(data, formats[Path(clip['file']).suffix])
    return audio


cache = source / 'audio' / 'published-cache.zip'
audio = packaged_audio(cache) if cache.is_file() else {}
if args.audio_pack:
    index = json.loads((args.audio_pack / 'manifest.json').read_text(encoding='utf-8'))
    for text, filename in index.items():
        clip = args.audio_pack / filename
        if clip.is_file():
            audio[text] = embedded_audio(clip.read_bytes(), 'audio/mp4')

for pack_name in ('omnivoice-level-one.zip', 'omnivoice-level-two.zip', 'omnivoice-level-two-senses.zip', 'omnivoice-level-two-core.zip', 'omnivoice-level-two-core-examples.zip', 'omnivoice-puppy.zip'):
    pack = source / 'audio' / pack_name
    if pack.is_file():
        audio.update(packaged_audio(pack))

path = args.output or output / '词语搭档-HSK一至六级Demo.html'
media = path.parent / 'audio' if path.resolve() == project / 'site/index.html' else None
add_word_audio(words['entries'], audio, media)

if args.require_complete_audio:
    expected = set(utterances(words['entries'], include_headwords=False))
    expected.update(entry['id'] if entry['id'] in audio else entry['display_word']
                    for entry in words['entries'])
    if missing := expected - audio.keys():
        parser.error(f'{len(missing)} of {len(expected)} required clips are missing.')

template = (source / 'index.html').read_text(encoding='utf-8')
parts = {
    '/* DEMO_STYLES */': (source / 'styles.css').read_text(encoding='utf-8'),
    '/* DEMO_SCRIPT */': '\n'.join((source / name).read_text(encoding='utf-8') for name in (
        *PRACTICE_FILES, 'practice.js', 'puppy-viewer.js', 'app.js',
    )),
    'DEMO_WORD_DATA': payload,
    'DEMO_SITE_ASSETS': json.dumps(assets, separators=(',', ':')),
    'DEMO_SPEECH_PACK': json.dumps(audio, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c'),
}
for placeholder, text in parts.items():
    assert template.count(placeholder) == 1
    template = template.replace(placeholder, text)

path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(template, encoding='utf-8')
print(f'{path.name} · {path.stat().st_size:,} bytes · {len(audio)} game audio clips')
