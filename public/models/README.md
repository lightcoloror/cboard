# Vosk 中文语音模型

## 模型下载说明

vosk-browser 需要语言模型才能进行语音识别。

### 推荐模型

中文小型模型 (约 42MB)：
- 名称: `vosk-model-small-cn-0.22`
- 下载: https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip

中文完整模型 (约 1.3GB)：
- 名称: `vosk-model-cn-0.22`
- 下载: https://alphacephei.com/vosk/models/vosk-model-cn-0.22.zip

### 安装步骤

1. 下载模型压缩包
2. 解压到 `public/models/` 目录
3. 使用 tar 打包: `tar -cvf vosk-model-small-cn-0.22.tar.gz vosk-model-small-cn-0.22/`
4. 确保路径为 `public/models/vosk-model-small-cn-0.22.tar.gz`

### 手动下载命令

```powershell
# PowerShell
Invoke-WebRequest -Uri "https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip" -OutFile "vosk-model-small-cn-0.22.zip"
Expand-Archive -Path "vosk-model-small-cn-0.22.zip" -DestinationPath "."
```

### 注意事项

- 小型模型适合在线/实时识别
- 完整模型准确率更高但加载慢
- 模型首次加载需要几秒钟
