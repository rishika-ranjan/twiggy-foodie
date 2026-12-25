export type ReplyLanguage = 'english' | 'hindi' | 'hinglish';

const HINGLISH_WORDS = new Set([
  'aap', 'abhi', 'accha', 'acha', 'aur', 'batao', 'chahiye', 'de',
  'dena', 'dikhao', 'garam', 'hai', 'hain', 'ho', 'hum', 'jaldi',
  'ka', 'karo', 'ke', 'khana', 'ki', 'ko', 'kuch', 'kya', 'liye',
  'mein', 'mera', 'meri', 'mujhe', 'nahi', 'sakta', 'sakte',
  'sasta', 'se', 'tum', 'yaar',
]);

export function resolveReplyLanguage(prompt: string, selected: ReplyLanguage): ReplyLanguage {
  const words = prompt.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.some((word) => HINGLISH_WORDS.has(word))) return 'hinglish';
  return selected;
}
