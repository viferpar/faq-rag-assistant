import {z, Document} from 'genkit';
import {toSql} from 'pgvector';
import {ai, embeddingModel, embeddingDimensions} from './config.js';
import {sql} from './db.js';

export const faqRetriever = ai.defineRetriever(
    {
        name: 'pgvector-faq',
        configSchema: z.object({
            k: z.number().optional(),
        }),
    },
    async (input, options) => {
        // Embed the query
        const embedding = (
            await ai.embed({
                embedder: embeddingModel,
                content: input,
                options: { dimensions: embeddingDimensions },
            })
        )[0]!.embedding;

        const limit = options.k ?? 5;

        // Negative inner product distance (used with vector_cosine_ops index)
        const vectorParam = toSql(embedding);
        const results = await sql.unsafe(
            `SELECT content, metadata
             FROM faq_documents
             ORDER BY embedding <#> $1 LIMIT $2`,
            [vectorParam, limit],
        );

        return {
            documents: results.map((row) => {
                return Document.fromText(
                    row['content'] as string,
                    typeof row['metadata'] === 'string'
                        ? JSON.parse(row['metadata'])
                        : row['metadata'] as Record<string, unknown>,
                );
            }),
        };
    },
);