# Ollama + LangChain.js 本地 RAG 系统

基于 Ollama 本地大模型 + LangChain.js + Chroma 向量库的检索增强生成（RAG）系统。

---

## 系统架构

```
用户问题
    ↓
Chroma 向量检索（nomic-embed-text embedding）
    ↓
相关文档块（topK）
    ↓
组装 Prompt（文档作为上下文）
    ↓
Ollama LLM 生成回答（qwen2.5:7b）
    ↓
流式输出回答
```

---

## 环境准备

### 1. 安装 Node.js 18+

官网：https://nodejs.org/

验证安装：
```bash
node -v   # 应显示 v18+
npm -v
```

### 2. 安装 Ollama

官网：https://ollama.com/download

```bash
# Windows/Mac/Linux 均支持
ollama --version
```

### 3. 下载模型

```bash
# 大语言模型（推荐 qwen2.5，对中文支持好，7B 版本普通电脑也能跑）
ollama pull qwen2.5:7b

# Embedding 模型（将文本转为向量的模型）
ollama pull nomic-embed-text
```

启动 Ollama 服务：
```bash
ollama serve
```

### 4. 启动 Chroma 向量数据库

Chroma 提供向量存储与检索。Windows x64 推荐使用 Docker（官方 CLI 暂不支持）：

```bash
# 在项目根目录执行（会创建 chroma_db 目录用于持久化）
docker run -d --name chroma -v ./chroma_db:/chroma/chroma -p 8000:8000 chromadb/chroma
```

验证：访问 http://localhost:8000/api/v1/heartbeat 应返回 `{"nanosecond heartbeat": ...}`

> Mac/Linux 也可使用 `npx chroma run` 启动本地 Chroma（Windows x64 不支持）。

### 5. 安装项目依赖

```bash
cd ollama-rag
npm install
```

> 项目已配置 `.npmrc` 以解决 LangChain 依赖版本冲突，直接 `npm install` 即可。

---

## 快速开始

### 第一步：放入待检索文档

将 PDF、TXT、MD、DOCX 等格式的文档放入 `documents/` 目录。

```
ollama-rag/
└── documents/
    ├── 论文.pdf
    ├── 笔记.txt
    └── 报告.docx
```

### 第二步：摄入文档（构建向量数据库）

```bash
npm run ingest
# 或
node src/index.js --ingest
```

输出示例：
```
📂 正在加载文档...
✅ 共加载 3 个文档
✂️  正在分割文本...
✅ 分割为 127 个文本块
🗄️  正在存入向量数据库...
🎉 摄入完成！127 个文本块已存入 Chroma
```

> ⚠️ 首次使用必须执行此步骤，之后除非添加新文档否则无需重复。

### 第三步：开始问答

```bash
npm start
# 或
node src/index.js
```

交互示例：
```
❓ 你: 什么是 RAG

🤖 回答中...
---
RAG（Retrieval-Augmented Generation）是一种结合检索和生成的技术架构...
[流式输出中...]
---

📚 参考文档：
  [1] documents/论文.pdf：RAG 是检索增强生成的缩写...
```

---

## 目录结构

```
ollama-rag/
├── src/
│   ├── index.js      # 主入口（命令行交互界面）
│   ├── ingest.js     # 文档摄入脚本（PDF/TXT等 → 向量数据库）
│   ├── chain.js      # RAG Chain（检索 + Prompt组装 + LLM生成）
│   └── config.js     # 全局配置（模型、路径、参数）
├── documents/        # 待检索的文档目录（放入你的文件）
├── chroma_db/        # Chroma 持久化数据（Docker 挂载，自动生成）
├── package.json
└── README.md
```

---

## 模块说明

| 文件 | 作用 |
|------|------|
| `config.js` | 集中管理配置：Ollama 地址、模型名称、分割参数等 |
| `ingest.js` | 文档加载 → 文本分割 → Embedding → 存入 Chroma |
| `chain.js` | RAG 核心：向量检索 + Prompt 组装 + LLM 流式生成 |
| `index.js` | 命令行交互：问答 / 检索调试 / 文档摄入 |

---

## 配置说明（src/config.js）

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `ollama.model` | `qwen2.5:7b` | 大语言模型，可换为 llama3、mistral 等 |
| `ollama.embeddingModel` | `nomic-embed-text` | Embedding 模型 |
| `vectorStore.url` | `http://localhost:8000` | Chroma 服务地址 |
| `vectorStore.collectionName` | `rag-documents` | Chroma 集合名称 |
| `textSplitter.chunkSize` | `500` | 每个文本块的字符数 |
| `textSplitter.chunkOverlap` | `50` | 相邻块的重叠字符数 |
| `retrieval.topK` | `5` | 每次检索返回的相关文档数 |

---

## 命令行参数

| 命令 | 作用 |
|------|------|
| `node src/index.js` | 启动问答交互 |
| `node src/index.js --ingest` | 重建向量数据库 |
| `node src/index.js --retrieve` | 检索调试（只查文档，不生成回答） |
| `exit` / `quit` | 退出问答 |

---

## 常见问题

### 1. Ollama 连接失败
```
Error: ECONNREFUSED
```
**原因**：Ollama 服务未启动。  
**解决**：运行 `ollama serve`

### 2. 模型未找到
```
Error: model not found
```
**解决**：运行 `ollama pull qwen2.5:7b`

### 3. Chroma 连接失败
```
ChromaConnectionError / ECONNREFUSED
```
**原因**：Chroma 服务未启动。  
**解决**：运行 `docker run -d --name chroma -v ./chroma_db:/chroma/chroma -p 8000:8000 chromadb/chroma`

### 4. 向量库为空
```
向量库不存在，请先运行 npm run ingest 摄入文档
```
**解决**：运行 `npm run ingest` 摄入文档

### 5. 检索效果差 / 回答不准确
- 检查文档是否放入 `documents/` 目录
- 尝试增加 `chunkOverlap`（默认50）
- 尝试减少 `chunkSize`（默认500）
- 使用 `--retrieve` 模式查看检索到了什么文档
