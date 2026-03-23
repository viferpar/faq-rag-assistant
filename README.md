# FAQ RAG Assistant

A command-line FAQ assistant that uses **RAG (Retrieval Augmented Generation)** to answer questions from a knowledge base of markdown documents.

Built with [Google Genkit](https://genkit.dev/), [Azure OpenAI](https://azure.microsoft.com/en-us/products/ai-services/openai-service), and [pgvector](https://github.com/pgvector/pgvector).

## How it works

1. **Index**: Parses markdown files, splits them into chunks, generates embeddings with `text-embedding-3-large`, and stores them in PostgreSQL + pgvector.
2. **Ask**: Embeds the user's question, retrieves the most relevant chunks via cosine similarity, and generates an answer with GPT using only the retrieved context.

## Tech stack

- **Genkit** — AI orchestration (indexer, retriever, embedder, generator)
- **Azure OpenAI** — Embeddings (`text-embedding-3-large`) and chat (`gpt-5-mini`)
- **pgvector** — Vector similarity search on PostgreSQL
- **TypeScript** — Fully typed, ESM modules
- **Commander** — CLI framework

## Quick start

### Prerequisites

- Docker
- Node.js 20+
- Azure OpenAI credentials

### 1. Start the database

```bash
docker compose up -d
```

### 2. Install dependencies

```bash
npm install
```

### 3. Set environment variables

```bash
export AZURE_OPENAI_API_KEY=your-key
export AZURE_OPENAI_ENDPOINT=https://your-endpoint.openai.azure.com
export AZURE_OPENAI_API_VERSION=2024-06-01
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/faq_db
```

### 4. Index your markdown files

```bash
npm run cli:index -- --source /path/to/markdown/files
```

### 5. Ask questions

```bash
npm run cli:ask
```

## Project structure

```
src/
├── config.ts           # Genkit + Azure OpenAI setup
├── db.ts               # PostgreSQL connection + schema
├── markdown-parser.ts  # Manifest reading + markdown chunking
├── indexer.ts           # Embed + store in pgvector
├── retriever.ts         # Query pgvector by similarity
├── cli.ts              # CLI entry point (index / ask)
└── index.ts            # Re-exports for Genkit UI
```

## Genkit Developer UI

```bash
npm run genkit:ui
```

Opens the Genkit web UI where you can test the indexer, retriever, and flows interactively.

## License

ISC