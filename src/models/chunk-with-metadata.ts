export interface ChunkWithMetadata {
    text: string;
    metadata: {
        title: string;
        category: string;
        tags: string[];
        article_id: string;
        source_file: string;
        chunk_index: number;
    };
}