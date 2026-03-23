import postgres from 'postgres';

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/faq_db';

export const sql = postgres(DATABASE_URL);

export async function ensureSchema(): Promise<void> {
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;

    await sql`
    CREATE TABLE IF NOT EXISTS faq_documents (
      id SERIAL PRIMARY KEY,
      content TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}',
      embedding vector(1536) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

    await sql`
    CREATE INDEX IF NOT EXISTS faq_documents_embedding_idx
      ON faq_documents USING hnsw (embedding vector_cosine_ops)
  `;

    await sql`
    CREATE TABLE IF NOT EXISTS indexed_files (
      article_id TEXT PRIMARY KEY,
      content_hash TEXT NOT NULL,
      indexed_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
}

export async function clearDocuments(): Promise<void> {
    await sql`TRUNCATE faq_documents`;
    await sql`TRUNCATE indexed_files`;
}

export async function getIndexedFiles(): Promise<Map<string, string>> {
    const rows = await sql`SELECT article_id, content_hash FROM indexed_files`;
    return new Map(rows.map((r) => [r['article_id'] as string, r['content_hash'] as string]));
}

export async function upsertIndexedFile(articleId: string, contentHash: string): Promise<void> {
    await sql`
    INSERT INTO indexed_files (article_id, content_hash, indexed_at)
    VALUES (${articleId}, ${contentHash}, NOW())
    ON CONFLICT (article_id) DO UPDATE SET content_hash = ${contentHash}, indexed_at = NOW()
  `;
}

export async function deleteArticleChunks(articleId: string): Promise<void> {
    await sql`DELETE FROM faq_documents WHERE metadata->>'article_id' = ${articleId}`;
    await sql`DELETE FROM indexed_files WHERE article_id = ${articleId}`;
}

export async function closeSql(): Promise<void> {
    await sql.end();
}