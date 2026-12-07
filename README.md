# verbnet

北京师范大学国际中文教育学院的汉语动词学习演示。包括 HSK 一级和二级词卡、复习词网、各级八类练习和互动小狗。

- [打开 verbnet](https://ruwang01.github.io/verbnet/)
- 在 `demo/` 中维护页面、练习和语音生成代码，在 `outputs/` 下的两份 HSK 动词语义网络 JSON 中维护教学数据。

语音由 [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 预先合成，使用 [sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) 的普通话女声 `zf_001`，合成速度设为该音色默认速度的 `0.84` 倍。模型采用 Apache 2.0 许可证。模型权重仅在构建时使用，网页直接播放内嵌音频。浏览器普通话语音可在音频缺失或播放失败时接替。

GitHub Actions 将单文件 HTML 发布到 GitHub Pages，并复用已缓存的普通话音频。缺少内嵌音频的条目使用浏览器发音。本地运行 `python3 demo/build.py` 可生成使用浏览器发音的 HTML。若需在本地重建带内嵌语音的版本，可在 Python 3.12 环境安装 `demo/speech-requirements.txt` 中的依赖，将 [模型包](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2) 解压到 `.build/model`，再运行以下命令。

```sh
python demo/speech-pack.py --model-dir .build/model/kokoro-int8-multi-lang-v1_1 --output .build/audio
python demo/build.py --audio-pack .build/audio --require-complete-audio
```
