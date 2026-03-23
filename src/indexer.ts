import chalk from 'chalk';
import { Document } from 'genkit/retriever';
import { toSql } from 'pgvector';
import { ai, embeddingModel, embeddingDimensions } from './config.js';
import { sql, ensureSchema } from './db.js';

const BATCH_SIZE = 20;

export const faqIndexer = ai.defineIndexer(
    { name: 'pgvector-faq' },
    async (docs) => {
        await ensureSchema();

        // Process in batches to respect Azure rate limits
        for (let i = 0; i < docs.length; i += BATCH_SIZE) {
            const batch = docs.slice(i, i + BATCH_SIZE);

            // Embed all documents in this batch
            for (const doc of batch) {
                const embedding = (
                    await ai.embed({
                        embedder: embeddingModel,
                        content: doc,
                        options: { dimensions: embeddingDimensions },
                    })
                )[0]!.embedding;

                await sql`
          INSERT INTO faq_documents (content, metadata, embedding)
          VALUES (
            ${doc.text},
            ${JSON.stringify(doc.metadata)},
            ${toSql(embedding)}
          )
        `;
            }

            console.log(chalk.dim(`  Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(docs.length / BATCH_SIZE)}`));
        }
    },
);

/**
 * Helper to create Document objects from chunks and index them.
 */
export async function indexChunks(
    chunks: Array<{ text: string; metadata: Record<string, unknown> }>,
): Promise<void> {
    const documents = chunks.map((c) => Document.fromText(c.text, c.metadata));

    await ai.index({
        indexer: faqIndexer,
        documents,
    });
}