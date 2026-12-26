"""Use entry-specific word recordings, preserving the game's existing clips."""

from base64 import b64encode
from hashlib import sha256
import json
from zipfile import ZipFile

from site_data import DEMO, WORD_AUDIO_PACKS


def add_word_audio(entries, audio, media):
    by_id = {entry['id']: entry for entry in entries}
    directory = DEMO / 'audio'
    catalogue = []
    if media:
        media.mkdir(parents=True, exist_ok=True)

    for filename, grades in WORD_AUDIO_PACKS.items():
        if not media and not any(e['source']['main_grade'] in grades for e in entries):
            continue
        # Local imports use one archive per group. The repository splits them by level.
        packs = [directory / filename] if (directory / filename).exists() else [
            path for grade in grades for path in sorted(directory.glob(f'hanyuq-{grade}-*.zip'))
        ]
        if not packs:
            raise FileNotFoundError(filename)
        for pack in packs:
            with ZipFile(pack) as archive:
                clips = json.loads(archive.read('manifest.json'))['clips']
                for key, clip in clips.items():
                    entry = by_id.get(key)
                    word, pinyin = clip['word'], clip['pinyin']
                    if entry:
                        src = entry['source']
                        grade = src['main_grade']
                        if grade not in grades or word != entry['display_word'] or pinyin != entry.get('teaching_pinyin', src['pinyin']):
                            raise ValueError(f'Unexpected headword {key} {word} {pinyin}')
                    elif 7 in grades and media:
                        grade = 7
                    else:
                        continue
                    if key in audio or word in audio:
                        continue
                    data = archive.read(clip['file'])
                    digest = sha256(data).hexdigest()
                    if digest != clip['sha256']:
                        raise ValueError(f'Audio checksum mismatch for {key}')
                    if media:
                        name = f'{key}-{digest[:12]}.mp3'
                        (media / name).write_bytes(data)
                        catalogue.append([grade, word, pinyin, name])
                        if entry:
                            audio[key] = f'audio/{name}'
                    else:
                        audio[key] = 'data:audio/mpeg;base64,' + b64encode(data).decode('ascii')
    if media:
        page = (DEMO / 'word-audio.html').read_text(encoding='utf-8')
        data = json.dumps(catalogue, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
        (media / 'index.html').write_text(page.replace('WORD_AUDIO_DATA', data), encoding='utf-8')
