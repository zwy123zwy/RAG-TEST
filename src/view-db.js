/**
 * view-db.js — 查看 Chroma 向量数据库
 *
 * 作用：列出集合、文档数量，并可预览部分文档内容
 *
 * 使用方式：node src/view-db.js
 */

import { ChromaClient } from 'chromadb';
import config from './config.js';

const chromaUrl = config.vectorStore.url || 'http://localhost:8000';
const { hostname, port: portStr, protocol } = new URL(chromaUrl);
const client = new ChromaClient({
  host: hostname,
  port: portStr ? parseInt(portStr, 10) : 8000,
  ssl: protocol === 'https:',
});

async function view() {
  console.log(`\n📊 Chroma 数据库: ${chromaUrl}\n`);

  const collections = await client.listCollections();
  console.log(`集合数量: ${collections.length}\n`);

  for (const col of collections) {
    const name = col.name ?? col.id ?? '未知';
    const count = await col.count();
    console.log(`  📁 ${name}`);
    console.log(`     文档数量: ${count}`);

    if (count > 0) {
      const peek = await col.peek({ limit: 3 });
      const ids = peek.ids ?? [];
      const docs = peek.documents ?? [];
      const metas = peek.metadatas ?? [];
      console.log(`     前几条预览:`);
      ids.forEach((id, i) => {
        let doc = Array.isArray(docs) ? docs[i] : docs?.[id];
        if (Array.isArray(doc)) doc = doc[0]; // Chroma 可能返回 string[][]
        const meta = Array.isArray(metas) ? metas[i] : metas?.[id];
        const src = meta?.source ?? '未知';
        const text = (doc ?? '(无内容)').toString();
        const preview = text.slice(0, 80).replace(/\n/g, ' ') + (text.length > 80 ? '...' : '');
        console.log(`       [${i + 1}] ${src}`);
        console.log(`           ${preview}`);
      });
    }
    console.log('');
  }
}

view().catch((err) => {
  console.error('❌ 查看失败:', err.message);
  if (err.message?.includes('connect') || err.message?.includes('ECONNREFUSED')) {
    console.error('   请先启动 Chroma 服务');
  }
  process.exit(1);
});
