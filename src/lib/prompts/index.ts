export {
  BUILT_IN_PROMPT_SLUGS,
  GROUNDING_AND_HONESTY_RULES,
  SourceReferenceGeminiSchema,
  SourceReferenceZodSchema,
  ConfidenceScoreZodSchema,
  renderPromptTemplate,
  type BuiltInPromptSlug,
  type PromptDefinition,
  type PromptKindValue,
  type SourceReference,
} from "@/lib/prompts/types";

export {
  DOCUMENT_SUMMARISATION_PROMPT,
  DOCUMENT_SUMMARISATION_VERSION,
  DOCUMENT_SUMMARISATION_VERSION_TAG,
  DocumentSummarisationGeminiSchema,
  DocumentSummarisationOutputSchema,
  type DocumentSummarisationOutput,
} from "@/lib/prompts/document-summarisation";

export {
  IMAGE_UNDERSTANDING_PROMPT,
  IMAGE_UNDERSTANDING_VERSION,
  IMAGE_UNDERSTANDING_VERSION_TAG,
  ImageUnderstandingGeminiSchema,
  ImageUnderstandingOutputSchema,
  type ImageUnderstandingOutput,
} from "@/lib/prompts/image-understanding";

export {
  INFORMATION_EXTRACTION_PROMPT,
  INFORMATION_EXTRACTION_VERSION,
  INFORMATION_EXTRACTION_VERSION_TAG,
  InformationExtractionGeminiSchema,
  InformationExtractionOutputSchema,
  type InformationExtractionOutput,
} from "@/lib/prompts/information-extraction";

export {
  BUILT_IN_PROMPTS,
  BUILT_IN_PROMPT_MAP,
  isBuiltInPromptSlug,
  getBuiltInPromptDefinition,
  type BuiltInPromptOutputMap,
} from "@/lib/prompts/catalog";
