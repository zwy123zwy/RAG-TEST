/**
 * chain.js — RAG Chain 封装模块
 *
 * 作用：封装 LangChain RAG（Retrieval-Augmented Generation）流程。
 *       将"用户问题"通过以下链路转换为"LLM 回答"：
 *
 *         用户问题
 *             ↓
 *         检索相似文档（Chroma 向量检索）
 *             ↓
 *         组装 Prompt（将检索到的文档作为上下文注入）
 *             ↓
 *         调用 Ollama LLM 生成回答
 *             ↓
 *         流式返回回答（Streaming tokens）
 */

import { Ollama } from '@langchain/community/llms/ollama';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { ChromaClient } from 'chromadb';
import { OllamaEmbeddings } from './ollama-embed.js';
import { createStuffDocumentsChain } from 'langchain/chains/combine_documents';
import { createRetrievalChain } from 'langchain/chains/retrieval';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import config from './config.js';

const chromaUrl = config.vectorStore.url || 'http://localhost:8000';
const { hostname, port: portStr, protocol } = new URL(chromaUrl);
const chromaClient = new ChromaClient({
  host: hostname,
  port: portStr ? parseInt(portStr, 10) : 8000,
  ssl: protocol === 'https:',
});

const llm = new Ollama({
  model: config.ollama.model,
  baseUrl: config.ollama.baseUrl,
  temperature: config.ollama.temperature,
  topP: config.ollama.topP,
  keepAlive: config.ollama.keepAlive,
});

const embeddings = new OllamaEmbeddings({
  model: config.ollama.embeddingModel,
  baseUrl: config.ollama.baseUrl,
});

const vectorStore = new Chroma(embeddings, {
  index: chromaClient,
  collectionName: config.vectorStore.collectionName,
});

const prompt = ChatPromptTemplate.fromTemplate(`
你是一个专业的助手，会根据提供的参考文档来回答用户的问题。

**重要规则：**
1. 只基于参考文档中的内容回答，不要编造信息
2. 如果文档中没有相关内容，请明确告知用户"文档中没有相关信息"
3. 如果文档内容不足以完全回答，请说明哪些部分不确定
4. 回答要清晰、有条理，适当引用文档原文

---
## 参考文档
{context}
---

## 用户问题
{input}

## 回答
`);

const combineDocsChain = await createStuffDocumentsChain({
  llm,
  prompt,
});

const retrievalChain = await createRetrievalChain({
  retriever: vectorStore.asRetriever({
    k: config.retrieval.topK,
  }),
  combineDocsChain,
});

export async function ask(query, onToken) {
  if (onToken) {
    const stream = await retrievalChain.stream({ input: query });
    let fullAnswer = '';
    let sourceDocuments = [];
    for await (const chunk of stream) {
      if (chunk.answer !== undefined) fullAnswer += chunk.answer;
      if (chunk.answer !== undefined) onToken(chunk.answer);
      if (chunk.context) sourceDocuments = chunk.context;
    }
    return { answer: fullAnswer, sourceDocuments };
  } else {
    const result = await retrievalChain.invoke({ input: query });
    return result;
  }
}

export async function retrieve(query, topK = 5) {
  const results = await vectorStore.similaritySearchWithScore(query, topK);
  return results.map(([doc, score]) => ({
    content: doc.pageContent,
    source: doc.metadata?.source ?? '未知',
    score: Math.round((1 - score) * 100) + '%',  // Chroma cosine 距离转相似度
  }));
}
