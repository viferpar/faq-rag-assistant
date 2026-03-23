import {embedderRef, genkit, z} from 'genkit';
import {azureOpenAI, gpt5Mini} from 'genkitx-azure-openai';
import {AzureOpenAI} from 'openai';

export const embeddingDimensions = 1536;

const EmbeddingConfigSchema = z.object({
    dimensions: z.number().optional(),
});

export const embeddingModel = embedderRef({
    name: 'custom/text-embedding-3-large',
    configSchema: EmbeddingConfigSchema,
    info: {
        dimensions: embeddingDimensions,
        label: 'Open AI - Text Embedding 3 Large',
        supports: {input: ['text']},
    },
});

export const ai = genkit({
    plugins: [azureOpenAI()],
});

ai.defineEmbedder(
    {
        info: embeddingModel.info!,
        configSchema: EmbeddingConfigSchema,
        name: embeddingModel.name,
    },
    async (input, options) => {
        const client = new AzureOpenAI();
        const embeddings = await client.embeddings.create({
            model: 'int-ms-cs-agents-aoi-sdc-text-embedding-3-large',
            input: input.map((d) => d.text),
            dimensions: options?.dimensions ?? embeddingDimensions,
        });
        return {
            embeddings: embeddings.data.map((d) => ({embedding: d.embedding})),
        };
    },
);

export const chatModel = gpt5Mini.withConfig({
    version: 'int-ms-cs-agents-aoi-sdc-gpt-5-mini',
});