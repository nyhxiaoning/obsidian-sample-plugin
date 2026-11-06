import type { AiPrompt } from '../ai/prompt-builder';
import type { ClassificationRequest } from './types';

export function buildClassificationPrompt(request: ClassificationRequest): AiPrompt {
	const system = [
		'You are a knowledge-base classification advisor.',
		'You must select exactly one supplied destination path.',
		'You cannot create, move, rename, write, or delete files.',
		'Return a JSON object only, with no Markdown fences or other text.',
		'Use exactly this schema: {"destinationPath":"one exact supplied path","rationale":"concise Chinese explanation"}.',
	].join('\n');
	const user = JSON.stringify({
		selectedFile: request.file,
		candidates: request.candidates,
		taxonomyRevision: request.taxonomyRevision,
		ruleGuidance: request.ruleGuidance,
		activeRules: request.activeRules,
	}, null, 2);
	return { system, user };
}
