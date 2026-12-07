# verbnet

北京师范大学国际中文教育学院的汉语动词学习演示。包括 HSK 一级词卡、复习词网、八类练习和互动小狗。

- [打开 verbnet](https://ruwang01.github.io/verbnet/)
- 在 `demo/` 中维护页面、练习和发音构建代码，在 `outputs/HSK一级动词语义网络.json` 中维护教学数据。

本地运行 `python3 demo/build.py` 可生成可直接打开的单文件 HTML。GitHub Pages 先发布网页，再尝试构建并发布带有内嵌语音的版本。发布后由浏览器播放嵌入的音频，网页使用者无需安装模型。音频缺失或播放失败时，使用浏览器普通话发音。

语音合成使用 [2Noise/ChatTTS](https://github.com/2noise/ChatTTS)。代码遵循 AGPLv3+，模型权重发布在 [Hugging Face](https://huggingface.co/2Noise/ChatTTS)，模型页标注 CC BY-NC 4.0。本演示用于非商业教学展示，仓库不分发模型权重。
