# OpenCode LLM 匿名 API 代理网关

> 免 API Key、免登录、自带 DeepSeek 双轨适配的 AI 代理网关

## 📋 项目简介

本代理网关架设在 **OpenCode AI 平台** 与你的本地 AI 客户端（如 Continue.dev、OpenCode CLI 等）之间，提供：

- **匿名免密访问** — 无需任何 API Key，自动使用 `Bearer public` 公共凭证
- **DeepSeek 双轨适配** — 自动拦截 DeepSeek 非标准 XML 工具调用，翻译为标准 OpenAI `tool_calls` 格式
- **零配置即用** — 安装依赖后一键启动，自动检测网络代理环境
- **流量透明化** — 完整的控制台日志，实时追踪每个请求的生命周期
- **大容量上下文** — 100MB 请求体限制，确保大体积代码和上下文传输不会爆仓

## ✨ 功能特性

| 特性 | 说明 |
|------|------|
| 🔑 **匿名访问** | 自动生成随机会话标识、项目标识、IP，保护隐私 |
| 🔄 **流式响应** | 完整支持 SSE 流式输出，实时推送 AI 对话内容 |
| ⚡ **DeepSeek XML 拦截** | 自动检测并拦截非标准工具调用标签，翻译为标准帧 |
| 🛡 **代码块免疫** | 智能识别 Markdown 代码块，防止误拦截 |
| 🧠 **思维链直放** | DeepSeek `reasoning_content` 原样透传，不丢推理过程 |
| 🌐 **代理自动检测** | 自动识别 `HTTP_PROXY` / `HTTPS_PROXY` 环境变量挂载 |
| 📊 **Swagger 文档** | 内置交互式 API 文档，浏览器访问 `/swagger` 即可查看 |
| ❤️ **健康检查** | `/health` 端点实时监控服务状态 |
| 🎯 **模型白名单过滤** | 自动过滤收费模型，仅保留可用免费模型 |

## 🚀 快速开始

### 前置条件

- [Node.js](https://nodejs.org/) >= 18

### 安装与启动

```bash
# 1. 克隆或进入项目目录
cd opencode-llm

# 2. 安装依赖
npm install

# 3. 创建环境变量文件（可选）
cp .env.example .env
# 编辑 .env，设置端口等参数（非必须，默认 3000）

# 4. 启动服务
node index.js
```

启动后你将看到：

```
====================================================================
  【500+ 行全量高弹性 · DeepSeek 双轨适配最强完全体】成功回位！
  · 本地服务挂载地址 : http://localhost:3000
  · 代理调度上游终点 : https://opencode.ai/zen/v1
  · 边缘健康检测通道 : http://localhost:3000/health
  · 原生 Tools 放行  : 100% 满血解封，支持 Agent 自由读写本地项目！
  · 代码隔离打散机制 : 已注入。完美支持用此 AI 代理重构、阅读代码本身！
====================================================================
```

### 与 Continue.dev 集成

在 Continue 的 `config.json` 中配置：

```json
{
  "models": [
    {
      "title": "OpenCode Anonymous",
      "provider": "openai",
      "model": "gpt-5-nano",
      "apiBase": "http://localhost:3000",
      "apiKey": "any-value"
    }
  ]
}
```

> ⚠️ 无需真正的 API Key，任意值即可。代理会自动使用 `Bearer public` 凭证。

## 🔧 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | `3000` | 服务端口 |
| `HTTP_PROXY` | - | HTTP 代理地址（如 `http://127.0.0.1:7890`） |
| `HTTPS_PROXY` | - | HTTPS 代理地址 |

## 📡 API 接口

所有接口兼容 OpenAI API 格式。

### `GET /v1/models`
获取可用匿名模型列表（自动过滤仅保留免费模型）。

### `POST /v1/chat/completions`
对话补全接口，支持 `stream: true/false`。

### `GET /health`
健康检查。

### `GET /swagger`
内置 Swagger UI 交互式文档页面。

## 🧠 工作原理

```
┌─────────────┐    请求     ┌──────────────────┐    透传     ┌──────────────┐
│  AI 客户端   │ ──────────→ │  OpenCode 代理    │ ──────────→ │  OpenCode AI │
│ (Continue等) │ ←────────── │  (本服务 localhost)│ ←────────── │  (云端 API)   │
└─────────────┘   响应      └──────────────────┘   响应      └──────────────┘
```

**DeepSeek 双轨适配详细流程：**

1. 客户端发送正常的 OpenAI 格式请求
2. 代理将请求透传给 OpenCode 云端
3. 云端返回流式响应（可能包含标准 `tool_calls` 或 DeepSeek 非标准 XML 格式）
4. 代理实时解析流式数据：
   - **轨道 A** — 原生标准 `tool_calls`：直接放行透传
   - **轨道 B** — DeepSeek XML 标签：拦截并翻译为标准 `tool_calls` 帧
   - **代码块免疫** — 检测到 Markdown 代码块时进入直通模式
5. 客户端收到标准 OpenAI 格式响应，无需感知底层差异

## 📄 项目结构

```
opencode-llm/
├── index.js          # 服务主入口，500+ 行核心逻辑
├── swagger.js        # Swagger/OpenAPI 文档定义
├── package.json      # 项目依赖和元信息
├── README.md         # 中文说明
└── README.en.md      # English documentation
```

## 📝 许可证

ISC
