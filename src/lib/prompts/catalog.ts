import {
  DOCUMENT_SUMMARISATION_PROMPT,
  type DocumentSummarisationOutput,
} from "@/lib/prompts/document-summarisation";
import {
  IMAGE_UNDERSTANDING_PROMPT,
  type ImageUnderstandingOutput,
} from "@/lib/prompts/image-understanding";
import {
  INFORMATION_EXTRACTION_PROMPT,
  type InformationExtractionOutput,
} from "@/lib/prompts/information-extraction";
import {
  BUILT_IN_PROMPT_SLUGS,
  type BuiltInPromptSlug,
  type PromptDefinition,
} from "@/lib/prompts/types";

export interface BuiltInPromptOutputMap {
  [BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION]: DocumentSummarisationOutput;
  [BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING]: ImageUnderstandingOutput;
  [BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION]: InformationExtractionOutput;
}

export const BUILT_IN_PROMPTS: PromptDefinition[] = [
  DOCUMENT_SUMMARISATION_PROMPT,
  IMAGE_UNDERSTANDING_PROMPT,
  INFORMATION_EXTRACTION_PROMPT,
];

export const BUILT_IN_PROMPT_MAP: {
  [K in BuiltInPromptSlug]: PromptDefinition<BuiltInPromptOutputMap[K]>;
} = {
  [BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION]: DOCUMENT_SUMMARISATION_PROMPT,
  [BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING]: IMAGE_UNDERSTANDING_PROMPT,
  [BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION]: INFORMATION_EXTRACTION_PROMPT,
};

export function isBuiltInPromptSlug(slug: string): slug is BuiltInPromptSlug {
  return slug in BUILT_IN_PROMPT_MAP;
}

export function getBuiltInPromptDefinition<TSlug extends BuiltInPromptSlug>(
  slug: TSlug
): PromptDefinition<BuiltInPromptOutputMap[TSlug]> {
  return BUILT_IN_PROMPT_MAP[slug];
}
