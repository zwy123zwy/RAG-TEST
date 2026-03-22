/**
 * ollama-embed.js — 兼容新版 Ollama API 的 Embedding 封装
 *
 * 新版 Ollama 使用 /api/embed 接口（旧版 /api/embeddings 已弃用会返回 404）
 * 此模块实现与 LangChain Embeddings 接口兼容的 Ollama 调用
 */

import { Embeddings } from '@langchain/core/embeddings';

export class OllamaEmbeddings extends Embeddings {
  constructor(params = {}) {
    super(params);
    this.model = params.model || 'nomic-embed-text';
    this.baseUrl = (params.baseUrl || 'http://localhost:11434').replace(/\/$/, '');
    this.keepAlive = params.keepAlive || '5m';
  }

  async _embed(texts) {
    const baseUrl = this.baseUrl.replace('http://localhost:', 'http://127.0.0.1:');
    // 优先使用新版 /api/embed，若 404 则回退到旧版 /api/embeddings
    const useBatch = texts.length > 1;
    let response = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        input: useBatch ? texts : texts[0],
        keep_alive: this.keepAlive,
      }),
    });

    if (response.status === 404) {
      // 旧版 Ollama 使用 /api/embeddings，且只支持单条
      const results = [];
      for (const text of texts) {
        response = await fetch(`${baseUrl}/api/embeddings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: this.model, prompt: text, keep_alive: this.keepAlive }),
        });
        if (!response.ok) throw new Error(`Request to Ollama server failed: ${response.status} ${response.statusText}`);
        const json = await response.json();
        results.push(json.embedding);
      }
      return results;
    }

    if (!response.ok) {
      throw new Error(`Request to Ollama server failed: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    const embeddings = json.embeddings;
    return Array.isArray(embeddings[0]) ? embeddings : [embeddings];
  }

  async embedDocuments(documents) {
    return this._embed(documents);
  }

  async embedQuery(document) {
    const result = await this.embedDocuments([document]);
    return result[0];
  }
}
