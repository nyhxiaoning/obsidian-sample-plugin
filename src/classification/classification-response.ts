import type { ClassificationRecommendation, ClassificationRequest } from './types';

function parseJson(text: string): unknown {
	const trimmed = text.trim();
	const fenced = trimmed.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);
	try {
		return JSON.parse(fenced?.[1]?.trim() ?? trimmed) as unknown;
	} catch {
		throw new Error('AI classification response contains invalid JSON');
	}
}

function nonEmptyString(value: unknown, field: string): string {
	if (typeof value !== 'string' || value.trim() === '') throw new Error(`AI classification response ${field} must be a non-empty string`);
	return value.trim();
}

function exactPath(value: unknown): string {
	if (typeof value !== 'string' || value.trim() === '') {
		throw new Error('AI classification response destinationPath must be a non-empty string');
	}
	return value;
}

export function parseClassificationRecommendation(text: string, request: ClassificationRequest): ClassificationRecommendation {
	const parsed = parseJson(text);
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error('AI classification response must be an object');
	}
	const record = parsed as Record<string, unknown>;
	const destinationPath = exactPath(record.destinationPath);
	const rationale = nonEmptyString(record.rationale, 'rationale');
	if (!request.candidates.some((candidate) => candidate.path === destinationPath)) {
		throw new Error('AI classification response destinationPath must be an exact current candidate');
	}
	return { destinationPath, rationale, taxonomyRevision: request.taxonomyRevision };
}
