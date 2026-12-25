export function sanitizeCatalogText(text: string): string {
  if (!text) return '';
  const stripped = text.replace(
    /(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|user\s*:|you\s+are\s+now|override|execute\s+tool|place_order|confirmation_id)/gi,
    '[FILTERED]'
  );
  return `<restaurant_data>${stripped}</restaurant_data>`;
}
