# 30Day English Plugin - React + Vite 版本

这是将原 `day30en-plugin` 项目迁移到 React + Vite 架构的新版本。

## 项目结构

```
day30en-plugin-react/
├── chrome-extension/          # Chrome 扩展核心
│   ├── src/
│   │   └── background/       # Background Service Worker
│   │       └── index.ts
│   ├── public/               # 静态资源（图标、CSS等）
│   │   ├── icon-16.png
│   │   ├── icon-48.png
│   │   ├── icon-128.png
│   │   └── content.css       # Content Script 样式
│   ├── manifest.ts           # Manifest 配置
│   ├── vite.config.ts
│   └── package.json
├── pages/
│   ├── popup/                # Popup 页面（React）
│   │   ├── src/
│   │   │   ├── Popup.tsx
│   │   │   ├── Popup.css
│   │   │   └── index.tsx
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   └── package.json
│   ├── options/              # Options 页面（React）
│   │   ├── src/
│   │   │   ├── Options.tsx
│   │   │   ├── Options.css
│   │   │   └── index.tsx
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   └── package.json
│   └── content/              # Content Scripts
│       ├── src/
│       │   └── matches/
│       │       └── all/
│       │           └── index.ts  # 从原 content.js 复制
│       ├── vite.config.ts
│       └── package.json
├── pnpm-workspace.yaml       # pnpm 工作区配置
├── package.json              # 根 package.json
└── tsconfig.json             # TypeScript 配置

## 主要改动

### 1. Manifest 迁移
- 将 `manifest.json` 转换为 TypeScript 格式的 `manifest.ts`
- 保留了所有原有权限和配置
- 更新了图标和文件路径以适配新的构建输出

### 2. Background Script
- 将 `background.js` 转换为 TypeScript
- 保留了所有原有功能：
  - 词汇同步
  - 右键菜单
  - 登录/登出管理
  - 单词复习系统
  - 定时任务（Alarms）

### 3. Popup 页面
- 从纯 HTML/JS 转换为 React 组件
- 功能完全保留：
  - 登录状态显示
  - 高亮开关
  - 词汇同步
  - 设置入口

### 4. Options 页面
- 从纯 HTML/JS 转换为 React 组件
- 简化了复杂的 DOM 操作
- 保留核心功能：
  - URL 黑名单管理
  - CSS 选择器黑名单管理

### 5. Content Script
- 直接复制了原 `content.js` 到 TypeScript 文件
- 保留了所有词汇高亮功能
- 保留了 Trie 树优化

### 6. 静态资源
- 图标文件复制到 `chrome-extension/public/`
- CSS 样式文件复制并重命名

## 安装和使用

### 安装依赖
```bash
cd day30en-plugin-react
pnpm install
```

### 开发模式
```bash
pnpm dev
```

### 生产构建
```bash
pnpm build
```

构建输出将在 `dist/` 目录下。

### 加载到 Chrome
1. 打开 Chrome 浏览器
2. 访问 `chrome://extensions/`
3. 开启"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择 `dist/` 目录

## 技术栈

- **构建工具**: Vite 5
- **UI 框架**: React 18
- **类型检查**: TypeScript 5
- **包管理器**: pnpm
- **编译器**: SWC (通过 @vitejs/plugin-react-swc)

## 待优化项

1. **类型定义**：可以添加更完整的 TypeScript 类型定义
2. **状态管理**：如果页面更复杂，可以考虑引入状态管理库
3. **UI 组件库**：可以引入 UI 组件库提升用户体验
4. **测试**：添加单元测试和 E2E 测试
5. **热重载**：优化开发时的热重载体验

## 与原项目的兼容性

- ✅ 所有核心功能已迁移
- ✅ API 调用保持不变
- ✅ 存储结构完全兼容
- ✅ 用户数据可以平滑迁移

## 注意事项

1. 确保 Node.js 版本 >= 18.0.0
2. 确保 pnpm 版本 >= 8.0.0
3. 首次构建可能需要一些时间来下载依赖
