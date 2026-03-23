import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {chunk} from 'llm-chunk';
import type {ChunkWithMetadata} from "./models/chunk-with-metadata.js";
import type {Manifest} from "./models/manifest.js";

const chunkingConfig = {
    minLength: 1000,
    maxLength: 2000,
    splitter: 'sentence',
    overlap: 100,
    delimiters: '',
} as const;

// text-embedding-3-large has a limit of 8192 tokens.
// Worst case ratio is ~1-2 chars/token (HTML, URLs, tables).
// 7000 chars at 1:1 ratio = 7000 tokens, safely under 8192.
const MAX_CHUNK_CHARS = 7_000;

function stripFrontmatter(content: string): string {
    const match = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
    return match ? content.slice(match[0].length) : content;
}

export interface ParsedArticle {
    articleId: string;
    contentHash: string;
    chunks: ChunkWithMetadata[];
}

/**
 * Read manifest.json and chunk each article's content.
 * Returns per-article data with content hashes for incremental indexing.
 */
export function processMarkdownDirectory(dirPath: string): {
    articles: ParsedArticle[];
    publishedArticleIds: Set<string>;
} {
    const manifestPath = path.join(dirPath, 'manifest.json');
    const manifest: Manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    const articles: ParsedArticle[] = [];
    const publishedArticleIds = new Set<string>();

    for (const article of manifest.articles) {
        if (article.status !== 'Published') continue;

        publishedArticleIds.add(article.article_id);

        const filePath = path.join(dirPath, article.file_path);

        if (!fs.existsSync(filePath)) {
            console.warn(`Warning: file not found, skipping: ${article.file_path}`);
            continue;
        }

        const raw = fs.readFileSync(filePath, 'utf-8');
        const content = stripFrontmatter(raw);

        if (!content.trim()) continue;

        const contentHash = createHash('sha256').update(content).digest('hex');
        const textChunks = chunk(content, chunkingConfig);

        const chunks: ChunkWithMetadata[] = textChunks.map((text, i) => {
            if (text.length > MAX_CHUNK_CHARS) {
                console.warn(`Warning: truncating oversized chunk (${text.length} chars) in ${article.file_path}, chunk ${i}`);
            }
            return {
                text: text.slice(0, MAX_CHUNK_CHARS),
                metadata: {
                    title: article.title,
                    category: article.category,
                    tags: article.tags,
                    article_id: article.article_id,
                    source_file: article.file_path,
                    chunk_index: i,
                },
            };
        });

        articles.push({articleId: article.article_id, contentHash, chunks});
    }

    return {articles, publishedArticleIds};
}