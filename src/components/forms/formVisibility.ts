import type { FormCondition, FormField, FormSection } from '@/types/forms';

type Values = Record<string, unknown> | undefined;

/** True when the condition holds for the current answers (no condition always holds). */
export const isConditionMet = (condition: FormCondition | undefined, values: Values): boolean => {
  if (!condition) return true;
  const actual = values?.[condition.field];

  switch (condition.operator) {
    case 'equals':
      return actual === condition.value;
    case 'notEquals':
      return actual !== condition.value;
    case 'contains':
      return Array.isArray(actual)
        ? actual.includes(condition.value)
        : String(actual ?? '').includes(String(condition.value));
    case 'isEmpty':
      return actual === undefined || actual === null || actual === '' || (Array.isArray(actual) && actual.length === 0);
    case 'isNotEmpty':
      return !(actual === undefined || actual === null || actual === '' || (Array.isArray(actual) && actual.length === 0));
    default:
      return true;
  }
};

/** Sections whose own condition holds, in template order. */
export const getVisibleSections = (sections: FormSection[], values: Values): FormSection[] =>
  sections.filter(section => isConditionMet(section.showWhen, values));

/** Fields the person can see right now: in a visible section and passing their own condition. */
export const getVisibleFields = (sections: FormSection[], values: Values): FormField[] =>
  getVisibleSections(sections, values).flatMap(section =>
    section.fields.filter(field => !field.hidden && isConditionMet(field.showWhen, values)),
  );

const hasAnswer = (value: unknown) =>
  value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);

/** Share of visible required fields that have an answer, 0-100. */
export const getCompletionPercent = (sections: FormSection[], values: Values): number => {
  const required = getVisibleFields(sections, values).filter(field => field.required);
  if (required.length === 0) return 100;
  const answered = required.filter(field => hasAnswer(values?.[field.name]));
  return Math.round((answered.length / required.length) * 100);
};
