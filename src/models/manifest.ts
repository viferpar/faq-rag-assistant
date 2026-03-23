import type {ManifestArticle} from "./manifest-article.js";

export interface Manifest {
    total_articles: number;
    articles: ManifestArticle[];
}