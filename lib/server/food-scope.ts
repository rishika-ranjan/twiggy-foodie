const FOOD_TERMS = /\b(food|foods|eat|eating|meal|meals|breakfast|lunch|dinner|snack|hungry|craving|restaurant|restaurants|menu|dish|dishes|cuisine|order|ordering|cart|checkout|delivery|deliver|delivered|takeaway|pickup|allergen|allergy|peanuts?|nuts?|gluten|dairy|soy|shellfish|vegetarian|veg|vegan|jain|spicy|dessert|platter|paneer|biryani|dosa|idli|samosa|roti|thali|thaali|pizza|burger|pasta|noodles|rice|curry|dal|chole|chai|coffee|khana|khaana|khane|bhook|bhukh|mangao|mangwao)\b|खाना|खाने|भूख|ऑर्डर|रेस्टोरेंट|मेन्यू|कार्ट|बिरयानी|पनीर/u;

const UNRELATED_TASKS = /\b(time complexity|space complexity|binary search|order of operations|algorithm|programming|coding|javascript|typescript|python|react|next\.?js|sql|math|mathematics|physics|chemistry|geography|history|politics|election|president|bitcoin|stocks?)\b|\b(?:write|compose|tell|create)\b[^.!?]*\b(?:poem|story|essay|joke|song|lyrics)\b/u;

const FOOD_FOLLOW_UP = /^(?:yes|yeah|yep|no|nope|ok|okay|sure|go ahead|do it|make it (?:one|two|three|four|five|\d+)|(?:add|remove) (?:one|two|\d+|that|it|those)(?: of (?:those|them))?|same as (?:before|last time)|my usual|show (?:more|options)|another option|something else|swap (?:that|it)(?: for .+)?|change (?:that|it)(?: to .+)?|less spicy|more spicy|tell me more|how long (?:will it take|does it take))[.!?\s]*$/u;

const GREETING = /^(?:hi|hello|hey|namaste|help|नमस्ते|हैलो)[.!?\s]*$/u;
const CONTEXT_DETAIL = /^(?:(?:what(?:'s| is) the )?(?:price|budget|eta)(?: (?:for|of) (?:that|it|those))?|(?:make it )?cheaper|(?:how many )?(?:portions?|servings?|plates?))[.!?\s]*$/u;

export function isFoodRelatedPrompt(text: string, hasFoodContext = false): boolean {
  const prompt = text.trim().toLowerCase();
  if (!prompt) return false;
  if (UNRELATED_TASKS.test(prompt)) return false;
  if (FOOD_TERMS.test(prompt)) return true;
  if (/₹\s*\d/u.test(prompt)) return true;
  if (GREETING.test(prompt)) return true;
  if (/^(?:my usual|same as last time)[.!?\s]*$/u.test(prompt)) return true;
  if (hasFoodContext && CONTEXT_DETAIL.test(prompt)) return true;
  return hasFoodContext && FOOD_FOLLOW_UP.test(prompt);
}

export function isFoodRelatedReply(text: string): boolean {
  const reply = text.toLowerCase();
  return FOOD_TERMS.test(reply) && !UNRELATED_TASKS.test(reply);
}

export function foodScopeRedirect(language: 'english' | 'hindi' | 'hinglish'): string {
  if (language === 'hindi') return 'मैं खाने, रेस्तराँ, कार्ट और ऑर्डर में मदद कर सकता हूँ। आप क्या खाना चाहेंगे?';
  if (language === 'hinglish') return 'Main food, restaurants, cart aur orders mein help kar sakta hoon. Aap kya khana chahenge?';
  return 'I can help with food, restaurants, your cart, and orders. What would you like to eat?';
}
