/**
 * ingest.js — 文档摄入脚本
 *
 * 作用：将 documents/ 目录下的所有文档读取进来，
 *       按 config.textSplitter.chunkSize 分割成小块，
 *       再通过 Ollama Embedding 模型转成向量，
 *       最后存储到 Chroma 向量数据库中。
 *
 * 前置条件：需先启动 Chroma 服务（Docker 或 npx chroma run）
 *
 * 使用方式：node src/ingest.js
 */

import { OllamaEmbeddings } from './ollama-embed.js';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { ChromaClient } from 'chromadb';
import { DirectoryLoader } from '@langchain/classic/document_loaders/fs/directory';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { TextLoader } from '@langchain/classic/document_loaders/fs/text';
import { CSVLoader } from '@langchain/community/document_loaders/fs/csv';
import { DocxLoader } from '@langchain/community/document_loaders/fs/docx';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import config from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const documentsPath = path.resolve(projectRoot, config.documents.directory);

async function ingest() {
  if (!fs.existsSync(documentsPath)) {
    fs.mkdirSync(documentsPath, { recursive: true });
    console.log(`⚠️  文档目录不存在，已创建: ${documentsPath}`);
    console.log('   请将 PDF/TXT/MD/DOCX/CSV 文件放入该目录后重新运行。\n');
    return;
  }

  const loader = new DirectoryLoader(documentsPath, {
    '.pdf': (filePath) => new PDFLoader(filePath),
    '.txt': (filePath) => new TextLoader(filePath),
    '.md': (filePath) => new TextLoader(filePath),
    '.csv': (filePath) => new CSVLoader(filePath),
    '.docx': (filePath) => new DocxLoader(filePath),
  });

  console.log('📂 正在加载文档...');
  const docs = await loader.load();
  console.log(`✅ 共加载 ${docs.length} 个文档`);

  if (docs.length === 0) {
    console.log('⚠️  未找到可加载的文档。');
    console.log(`   支持的格式：.pdf .txt .md .csv .docx`);
    console.log(`   请将文件放入 ${documentsPath}\n`);
    return;
  }

  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: config.textSplitter.chunkSize,
    chunkOverlap: config.textSplitter.chunkOverlap,
    separators: ['\n\n', '\n', '。', '！', '？', ' ', ''],
  });

  console.log('✂️  正在分割文本...');
  const splitDocs = await textSplitter.splitDocuments(docs);
  console.log(`✅ 分割为 ${splitDocs.length} 个文本块`);

  const embeddings = new OllamaEmbeddings({
    model: config.ollama.embeddingModel,
    baseUrl: config.ollama.baseUrl,
  });

  const chromaUrl = config.vectorStore.url || 'http://localhost:8000';
  const { hostname, port: portStr, protocol } = new URL(chromaUrl);
  const chromaClient = new ChromaClient({
    host: hostname,
    port: portStr ? parseInt(portStr, 10) : 8000,
    ssl: protocol === 'https:',
  });

  try {
    await chromaClient.deleteCollection({ name: config.vectorStore.collectionName });
    console.log('🗑️  已清空原有集合');
  } catch (e) {
    if (!e.message?.includes('not found') && !e.message?.includes('404')) {
      console.warn('   清空集合时:', e.message);
    }
  }

  const vectorStore = new Chroma(embeddings, {
    index: chromaClient,
    collectionName: config.vectorStore.collectionName,
    collectionMetadata: { 'hnsw:space': 'cosine' },
  });

  console.log('🗄️  正在存入向量数据库...');
  await vectorStore.addDocuments(splitDocs);

  console.log(`🎉 摄入完成！${splitDocs.length} 个文本块已存入 Chroma`);
  console.log(`📁 Chroma 服务: ${chromaUrl}\n`);
}

export default ingest;

// 直接运行此脚本时执行摄入；被 index.js --ingest 导入时不自动执行
const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  ingest().catch((err) => {
    console.error('❌ 摄入失败:', err.message);
    if (err.message?.includes('ChromaConnectionError') || err.message?.includes('Failed to connect to chromadb')) {
      console.error('   提示：请先启动 Chroma 服务。Windows x64 使用 Docker:');
      console.error('   docker run -d --name chroma -v ./chroma_db:/chroma/chroma -p 8000:8000 chromadb/chroma');
    } else if (err.message?.includes('404') || err.message?.includes('Request to Ollama')) {
      console.error('   提示：Ollama 返回 404，请检查：');
      console.error('   1. Ollama 服务已启动 (ollama serve)');
      console.error(`   2. Embedding 模型已下载: ollama pull ${config.ollama.embeddingModel}`);
    }
    process.exit(1);
  });
}
