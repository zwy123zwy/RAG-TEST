/**
 * index.js — RAG 系统主入口（命令行交互界面）
 *
 * 作用：提供命令行交互界面，支持：
 *   1. 向量数据库初始化（首次使用前必须运行）
 *   2. 问答模式（输入问题 → RAG 检索 + LLM 生成回答 → 流式输出）
 *   3. 检索调试模式（查看检索到了哪些文档）
 *
 * 使用方式：
 *   node src/index.js            → 启动问答交互
 *   node src/index.js --ingest   → 初始化/重建向量数据库
 *   node src/index.js --retrieve → 仅检索，不生成回答
 *
 * 依赖模块：
 *   - config.js     — 读取配置参数
 *   - ingest.js     — 文档摄入
 *   - chain.js      — RAG Chain（检索 + 生成）
 */

import * as readline from 'readline';
import { ask, retrieve } from './chain.js';
import config from './config.js';

// ========== 命令行界面设置 ==========
/**
 * readline.createInterface 创建 Node.js 标准输入输出交互界面。
 * 这样可以在终端中实现类似 ChatGPT 的输入输出交互。
 */
const rl = readline.createInterface({
  input:  process.stdin,
  output: process.stdout,
});

/**
 * 封装一个 promise 版本的 readline.question，
 * 方便在 async 函数中用 await 获取用户输入。
 */
const question = (prompt) =>
  new Promise((resolve) => rl.question(prompt, resolve));

// ========== 打印欢迎信息 ==========
function printBanner() {
  console.log('\n' + '='.repeat(60));
  console.log('  🤖 Ollama + LangChain.js 本地 RAG 系统');
  console.log('='.repeat(60));
  console.log(`  LLM 模型:    ${config.ollama.model}`);
  console.log(`  Embedding:  ${config.ollama.embeddingModel}`);
  console.log(`  向量库:     Chroma (${config.vectorStore.url || 'http://localhost:8000'})`);
  console.log(`  文档目录:   ${config.documents.directory}`);
  console.log('='.repeat(60) + '\n');
}

// ========== 问答模式 ==========
/**
 * 交互式问答循环：
 *   1. 打印提示符 >
 *   2. 等待用户输入问题
 *   3. 调用 ask() 函数执行 RAG
 *   4. 流式输出 LLM 回答（逐字显示）
 *   5. 回答结束后打印参考来源
 *   6. 循环回到步骤 1
 *
 * 按 Ctrl+C 或输入 exit 退出程序。
 */
async function chatMode() {
  printBanner();
  console.log('💡 输入问题，RAG 会先检索相关文档，再由 LLM 生成回答。\n');

  while (true) {
    const userInput = await question('❓ 你: ');
    const query = userInput.trim();

    // 处理退出命令
    if (query.toLowerCase() === 'exit' || query.toLowerCase() === 'quit' || query === 'q') {
      console.log('\n👋 再见！');
      rl.close();
      return;
    }

    if (!query) {
      console.log('⚠️  请输入问题。\n');
      continue;
    }

    // 空行分隔上一次问答
    console.log('\n🤖 回答中...\n---');

    try {
      // 调用 RAG chain，流式输出
      const result = await ask(query, (token) => {
        process.stdout.write(token); // 逐 token 输出，不换行
      });

      console.log('\n---\n');

      // 打印参考来源文档（stream 返回 sourceDocuments，invoke 返回 context）
      const docs = result.sourceDocuments || result.context || [];
      if (docs.length > 0) {
        console.log('📚 参考文档：');
        docs.forEach((doc, i) => {
          const source = doc.metadata?.source || '未知来源';
          const content = doc.page_content || doc.pageContent || '';
          const preview = content.slice(0, 100).replace(/\n/g, ' ');
          console.log(`  [${i + 1}] ${source}：${preview}...`);
        });
      }

      console.log('');
    } catch (err) {
      console.error(`\n❌ 错误: ${err.message}`);
      if (err.message.includes('ECONNREFUSED') || err.message.includes('connect')) {
        console.error('   提示：请确保 Ollama 与 Chroma 服务正在运行');
        console.error('   - Ollama: ollama serve');
        console.error('   - Chroma: docker run -d --name chroma -v ./chroma_db:/chroma/chroma -p 8000:8000 chromadb/chroma');
      } else if (err.message.includes('model not found')) {
        console.error(`   提示：请先下载模型，运行: ollama pull ${config.ollama.model}`);
      }
      console.log('');
    }
  }
}

// ========== 检索调试模式 ==========
/**
 * 不经过 LLM，仅执行向量检索。
 * 用于查看：给定问题会检索到哪些文档块，检索质量如何。
 * 方便在 RAG 效果不好时诊断是"检索"出了问题还是"生成"出了问题。
 */
async function retrieveMode() {
  printBanner();
  console.log('🔍 检索调试模式 — 仅检索相关文档，不生成回答\n');
  console.log('输入 exit 退出此模式\n');

  while (true) {
    const userInput = await question('🔎 查询: ');
    const query = userInput.trim();

    if (query.toLowerCase() === 'exit' || query === 'q') {
      rl.close();
      return;
    }

    if (!query) continue;

    try {
      const results = await retrieve(query, config.retrieval.topK);
      console.log('\n📄 检索结果：\n');
      results.forEach((r, i) => {
        console.log(`--- 结果 ${i + 1} (相似度: ${r.score}) ---`);
        console.log(r.content.slice(0, 300) + (r.content.length > 300 ? '...' : ''));
        console.log(`来源: ${r.source}\n`);
      });
    } catch (err) {
      console.error(`\n❌ 错误: ${err.message}\n`);
    }
  }
}

// ========== 入口分发器 ==========
/**
 * 根据命令行参数决定进入哪种模式：
 *   --ingest   → 运行文档摄入脚本（import 动态执行）
 *   --retrieve → 检索调试模式
 *   (无参数)   → 默认进入问答交互模式
 */
const args = process.argv.slice(2);

if (args.includes('--ingest')) {
  console.log('🔄 启动文档摄入流程...\n');
  const { default: ingest } = await import('./ingest.js');
  try {
    await ingest();
    process.exit(0);
  } catch (err) {
    console.error('❌ 摄入失败:', err.message);
    if (err.message?.includes('connect') || err.message?.includes('ECONNREFUSED')) {
      console.error('   提示：请先启动 Chroma 服务。Windows x64 使用 Docker:');
      console.error('   docker run -d --name chroma -v ./chroma_db:/chroma/chroma -p 8000:8000 chromadb/chroma');
    }
    process.exit(1);
  }
}

if (args.includes('--retrieve')) {
  await retrieveMode();
  process.exit(0);
}

// 默认：问答交互模式
await chatMode();
