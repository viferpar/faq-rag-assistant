import chalk from 'chalk';
import {Command} from 'commander';
import {createInterface} from 'node:readline';
import ora from 'ora';
import {ai, chatModel} from './config.js';
import {ensureSchema, clearDocuments, closeSql, getIndexedFiles, upsertIndexedFile, deleteArticleChunks} from './db.js';
import {indexChunks} from './indexer.js';
import {processMarkdownDirectory} from './markdown-parser.js';
import type {ChunkWithMetadata} from './models/chunk-with-metadata.js';
import {faqRetriever} from './retriever.js';

// ── UI styles ─────────────────────────────────────────────────
const ui = {
    banner: chalk.cyan.bold,
    info: chalk.gray,
    success: chalk.green.bold,
    warn: chalk.yellow,
    error: chalk.red,
    prompt: chalk.green.bold,
    answer: chalk.white,
    source: chalk.cyan,
    dim: chalk.dim,
};

const program = new Command();

program
    .name('faq-cli')
    .description('CLI FAQ answerer using Genkit + pgvector RAG');

// ── index command ──────────────────────────────────────────────
program
    .command('index')
    .description('Index markdown FAQ files into pgvector')
    .option(
        '--source <path>',
        'Path to the markdown files directory',
        '/Users/vicent.ferrandiz/Projects/98_OTHERS/zoho-downloader/output',
    )
    .option('--clear', 'Clear existing documents before indexing', false)
    .action(async (opts: { source: string; clear: boolean }) => {
        try {
            await ensureSchema();

            if (opts.clear) {
                console.log(ui.warn('Clearing existing documents...'));
                await clearDocuments();
            }

            console.log(ui.info(`Processing markdown files from: ${opts.source}`));
            const {articles, publishedArticleIds} = processMarkdownDirectory(opts.source);
            const totalChunks = articles.reduce((sum, a) => sum + a.chunks.length, 0);
            console.log(ui.info(`Found ${articles.length} articles, ${totalChunks} chunks`));

            const indexed = await getIndexedFiles();

            // Detect removed articles (were indexed but no longer published)
            const removedIds = [...indexed.keys()].filter((id) => !publishedArticleIds.has(id));
            for (const id of removedIds) {
                console.log(ui.warn(`  Removing deleted article: ${id}`));
                await deleteArticleChunks(id);
            }

            // Filter to new or changed articles
            const toIndex = articles.filter((a) => indexed.get(a.articleId) !== a.contentHash);
            const skipped = articles.length - toIndex.length;

            if (skipped > 0) console.log(ui.dim(`Skipping ${skipped} unchanged articles`));

            if (toIndex.length === 0) {
                console.log(ui.success('Nothing to index — everything is up to date.'));
                return;
            }

            // Delete old chunks for changed articles before re-indexing
            for (const a of toIndex) {
                if (indexed.has(a.articleId)) {
                    await deleteArticleChunks(a.articleId);
                }
            }

            const chunks: ChunkWithMetadata[] = toIndex.flatMap((a) => a.chunks);
            console.log(ui.info(`Indexing ${toIndex.length} articles (${chunks.length} chunks)...`));
            await indexChunks(chunks);

            // Update indexed_files tracking
            for (const a of toIndex) {
                await upsertIndexedFile(a.articleId, a.contentHash);
            }

            console.log(ui.success(`\nDone! Indexed ${chunks.length} chunks from ${toIndex.length} articles.`));
            if (removedIds.length > 0) console.log(ui.warn(`Removed ${removedIds.length} deleted articles.`));
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            console.error(ui.error('\nIndexing failed:'), msg);
            process.exitCode = 1;
        } finally {
            await closeSql();
        }
    });

// ── ask command ────────────────────────────────────────────────
program
    .command('ask')
    .description('Ask questions against the indexed FAQ documents')
    .action(async () => {
        const rl = createInterface({
            input: process.stdin,
            output: process.stdout,
            prompt: ui.prompt('\n? '),
            terminal: true,
        });

        console.log(ui.banner('\n+----------------------------------------------------+'));
        console.log(ui.banner('|       FAQ Assistant - Interactive Mode              |'));
        console.log(ui.banner('+----------------------------------------------------+'));
        console.log(ui.info('Ask questions about FAQ support.'));
        console.log(ui.info('Commands: exit, quit, or Ctrl+C to leave\n'));

        rl.prompt();

        rl.on('line', async (line) => {
            const trimmed = line.trim();

            if (!trimmed) {
                rl.prompt();
                return;
            }

            if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
                rl.close();
                return;
            }

            rl.pause();
            let spinner;

            try {
                spinner = ora('Searching knowledge base...').start();

                // Retrieve relevant documents
                const docs = await ai.retrieve({
                    retriever: faqRetriever,
                    query: trimmed,
                    options: {k: 5},
                });

                spinner.text = 'Generating answer...';

                // Build context and sources separately
                const context = docs
                    .map((doc, i) => `[${i + 1}]\n${doc.text}`)
                    .join('\n\n');

                const uniqueTitles = [...new Set(
                    docs.map((doc) => (doc.metadata ?? {})['title'] as string ?? 'Unknown'),
                )];
                const sources = uniqueTitles.map((t) => `- ${t}`).join('\n');

                // Generate answer with RAG
                const {text} = await ai.generate({
                    model: chatModel,
                    prompt: `You are a FAQ support assistant. Answer the user's question based ONLY on the following context snippets. If the context doesn't contain enough information to answer, say so clearly.

Write naturally as an expert who simply knows the information. Do NOT mention document numbers, titles, file names, or any internal metadata in your answer.

Context:
${context}

Question: ${trimmed}

Answer concisely in the same language as the question. After your answer, add these two sections in this exact order:

1. A natural follow-up suggestion in the same language as the question, phrased conversationally like: "Would you also like to know about...?" or "You might also be interested in..." followed by 2-3 brief topic suggestions inline (not as a list).

2. Sources:
${sources}`,
                    docs,
                });

                spinner.succeed('Answer ready');
                console.log(ui.answer('\n' + text + '\n'));
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                if (spinner) spinner.fail('Something went wrong');
                console.error(ui.error('\nError:'), msg);

                if (msg.includes('connect') || msg.includes('ECONNREFUSED')) {
                    console.log(ui.warn('\nTip: Check that PostgreSQL is running and accessible.'));
                }
                if (msg.includes('Azure') || msg.includes('openai') || msg.includes('401') || msg.includes('404')) {
                    console.log(ui.warn('\nTip: Verify your Azure OpenAI environment variables are set correctly.'));
                }
            } finally {
                rl.resume();
                rl.prompt();
            }
        });

        rl.on('close', async () => {
            console.log(ui.banner('\nGoodbye!\n'));
            await closeSql();
            process.exit(0);
        });
    });

program.parse();
