const allowedCounts = [5, 10, 15, 20];
export const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
export const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const keys = (value, expected) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === expected.length &&
  expected.every(key => Object.hasOwn(value, key));

export function cleanText(value, max) {
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed() || /\u0000/.test(value)) return null;
  return value.trim() || null;
}

export function readQuestions(value) {
  if (!Array.isArray(value) || !allowedCounts.includes(value.length)) return null;
  const questions = [];
  for (const item of value) {
    if (!keys(item, ['text', 'options', 'correct']) || !Array.isArray(item.options) ||
        item.options.length !== 4 || !validChoice(item.correct)) return null;
    const text = cleanText(item.text, 180);
    const options = item.options.map(option => cleanText(option, 80));
    if (!text || options.some(option => !option)) return null;
    questions.push({ text, options, correct: item.correct });
  }
  return questions;
}

function validChoice(value) {
  return Number.isInteger(value) && value >= 0 && value < 4;
}

export function score(questions, choices) {
  if (!Array.isArray(choices) || choices.length !== questions.length || !choices.every(validChoice)) return null;
  return questions.reduce((sum, item, i) => sum + Number(item.correct === choices[i]), 0);
}

export function publicQuiz(row) {
  return { ownerName: row.owner_name, questions: row.questions.map(({ text, options }) => ({ text, options })) };
}
