# 快速开始指南

## 安装

```bash
# 安装 pnpm（如果尚未安装）
npm install -g pnpm

# 安装项目依赖
pnpm install
```

## 开发

```bash
# 开发模式（带热重载）
pnpm dev
```

## 构建

```bash
# 生产构建
pnpm build
```

构建后的文件会输出到 `dist/` 目录。

## 加载到 Chrome

1. 打开 Chrome 浏览器
2. 访问 `chrome://extensions/`
3. 开启右上角的"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择项目中的 `dist/` 目录

## 项目结构

```
day30en-plugin-react/
├── chrome-extension/     # 扩展核心（background、manifest等）
├── pages/
│   ├── popup/           # 弹窗页面（React）
│   ├── options/         # 设置页面（React）
│   └── content/         # 内容脚本
└── dist/                # 构建输出目录
```

## 主要功能

- ✅ 右键菜单添加单词到词汇本
- ✅ 页面单词高亮显示
- ✅ 词汇同步
- ✅ URL 黑名单
- ✅ CSS 选择器黑名单
- ✅ 单词复习提醒

## 开发注意事项

1. 修改代码后，需要在 Chrome 扩展页面点击"重新加载"图标
2. Background script 的改动需要完全重新加载扩展
3. Content script 的改动需要刷新对应的网页
4. Popup 和 Options 页面可以直接刷新查看更改

## 技术栈

- React 18
- TypeScript 5
- Vite 5
- pnpm (工作区模式)
