# verbnet

北京师范大学国际中文教育学院的汉语动词学习演示。包括 HSK 一至五级词卡、复习词网、各级八类练习和互动小狗。

- [打开 verbnet](https://ruwang01.github.io/verbnet/)
- 在 `demo/` 中维护页面、练习和语音生成代码，在 `outputs/` 下的五份 HSK 动词语义网络 JSON 中维护教学数据。

一级的 470 条语音由 [OmniVoice](https://github.com/k2-fsa/OmniVoice) 预先合成，存放在 `demo/audio/omnivoice-level-one.zip`。互动小狗的 7 条 OmniVoice 童声台词存放在 `demo/audio/omnivoice-puppy.zip`。GitHub Pages 构建时按原文匹配音频并嵌入网页，保留词卡审核通过的原文件。OmniVoice 的预训练权重采用 [CC BY-NC 许可](https://huggingface.co/k2-fsa/OmniVoice#license)，此站的音频供非商业教学演示。

其他条目可播放已缓存的 [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 普通话音频，缺少录制音频或播放失败时可使用浏览器语音。GitHub Actions 将单文件 HTML 发布到 GitHub Pages。本地运行 `python3 demo/build.py` 可生成包含一级和小狗 OmniVoice 音频的 HTML。如需在本地重建 Kokoro 补充音频，可在 Python 3.12 环境安装 `demo/speech-requirements.txt` 中的依赖，将 [模型包](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2) 解压到 `.build/model`，再运行以下命令。

```sh
python demo/speech-pack.py --model-dir .build/model/kokoro-int8-multi-lang-v1_1 --output .build/audio
python demo/build.py --audio-pack .build/audio --require-complete-audio
```
