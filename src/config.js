/**
 * config.js — 全局配置模块
 *
 * 作用：集中管理所有可配置参数，包括：
 *   1. Ollama 服务地址和模型名称
 *   2. Embedding 模型名称
 *   3. 向量数据库路径
 *   4. 文档目录路径
 *   5. 文本分割参数
 *
 * 使用方式：import config from './config.js' 后直接访问 config.XXX
 */

const config = {
  // ========== Ollama 模型配置 ==========
  ollama: {
    baseUrl: 'http://localhost:11434', // Ollama 服务地址（本地部署）
    model: 'qwen3-coder:480b-cloud',               // 用于生成回答的大模型，可替换为 llama3、mistral 等
    embeddingModel: 'nomic-embed-text', // 用于生成向量嵌入的模型（需支持 embedding）
    temperature: 0.7,                   // 生成随机性：0=确定性强，1=创意性强
    topP: 0.9,                          // 核采样参数
    keepAlive: '5m',                    // 模型在内存中保持活跃的时间
  },

  // ========== 向量数据库配置 ==========
  vectorStore: {
    url: 'http://localhost:8000',   // Chroma 服务地址（需先运行，见 README）
    path: './chroma_db',            // 持久化路径（Docker 挂载用）
    collectionName: 'rag-documents',
  },

  // ========== 文档处理配置 ==========
  documents: {
    directory: './documents', // 待导入的文档目录，支持 PDF/TXT/MD/DOCX 等
  },

  // ========== 文本分割配置 ==========
  textSplitter: {
    chunkSize: 500,    // 每个文本块的字符数（不宜过大，影响检索精度）
    chunkOverlap: 50,  // 块与块之间的重叠字符数（保持上下文连贯性）
  },

  // ========== RAG 检索配置 ==========
  retrieval: {
    topK: 5, // 每次检索返回的最相关 chunks 数量
  },
};

export default config;
