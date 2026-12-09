# AAC 增强系统 - 开发文档

## 概述

本系统基于 Cboard 开源项目，集成语音识别 (vosk)、自然语言生成 (NLG) 和文本转语音 (TTS) 功能，为语言障碍人士提供增强型辅助沟通体验。

---

## 快速开始

```bash
# 安装依赖
cd cboard
npm install --legacy-peer-deps

# 启动开发服务器
npm start
```

访问 http://localhost:3000

---

## 组件清单

### 核心组件

| 组件 | 路径 | 说明 |
|------|------|------|
| VoiceInput | `components/VoiceInput/` | 语音输入 (vosk-browser) |
| SymbolGenerator | `components/SymbolGenerator/` | 符号→句子生成 |
| AACEnhancedToolbar | `components/AACEnhanced/` | 整合工具栏 |

### 辅助组件

| 组件 | 说明 |
|------|------|
| ErrorBoundary | 错误捕获和友好提示 |
| LoadingState | 加载状态显示 |
| useAccessibility | 无障碍辅助 Hooks |
| useOffline | 离线检测和存储 |

---

## API 服务

### Mock 模式 (默认)

无需配置，使用 `src/api/mockAPI.js` 提供离线功能：
- 21 个预设符号
- 11 个句子模板
- Web Speech API TTS

### 真实 API 模式

配置环境变量后切换：

```javascript
import apiService from './api/mockAPI';
apiService.setUseRealAPI(true);
```

---

## 目录结构

```
cboard/
├── public/
│   └── models/          # vosk 语言模型
├── src/
│   ├── api/
│   │   └── mockAPI.js   # 离线 API
│   └── components/
│       ├── AACEnhanced/
│       │   ├── AACEnhancedToolbar.js
│       │   ├── ErrorBoundary.js
│       │   ├── LoadingState.js
│       │   ├── useAccessibility.js
│       │   └── useOffline.js
│       ├── VoiceInput/
│       └── SymbolGenerator/
```

---

## 无障碍支持

### 实现的功能

- ✅ ARIA 标签
- ✅ 键盘导航 (方向键、Enter、Home/End)
- ✅ 屏幕阅读器公告
- ✅ 焦点管理
- ✅ 高对比度支持 (依赖 Material-UI)

### 使用示例

```javascript
import { useAccessibilityAnnounce } from './components/AACEnhanced';

const MyComponent = () => {
  const announce = useAccessibilityAnnounce();
  
  const handleAction = () => {
    announce('操作已完成', 'polite');
  };
};
```

---

## 离线模式

### 自动检测

```javascript
import { useOfflineDetection } from './components/AACEnhanced/useOffline';

const { isOnline, wasOffline } = useOfflineDetection();
```

### 数据缓存

```javascript
import { useOfflineStorage } from './components/AACEnhanced/useOffline';

const { saveData, loadData } = useOfflineStorage();
await saveData('symbols', symbolData);
const cached = await loadData('symbols');
```

---

## 语音模型

下载中文模型: https://alphacephei.com/vosk/models

推荐: `vosk-model-small-cn-0.22` (42MB)

放置路径: `public/models/vosk-model-small-cn-0.22.tar.gz`
