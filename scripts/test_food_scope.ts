import assert from 'node:assert/strict';
import { foodScopeRedirect, isFoodRelatedPrompt, isFoodRelatedReply } from '../lib/server/food-scope';

for (const prompt of [
  'What is the time complexity of binary search?',
  'Explain quantum physics',
  'Tell me a joke about pizza',
  'What is the time complexity of adding a dish to the cart?',
  'Who is the president?',
  'Write a SQL query to find restaurants',
  'What is the order of operations in math?',
  'What is the price of a phone?',
]) {
  assert.equal(isFoodRelatedPrompt(prompt, true), false, prompt);
}

for (const prompt of [
  'Order something spicy under ₹300 in 30 mins',
  'Find a paneer dish with no peanuts',
  'Mujhe khana mangao',
  'मुझे पनीर खाना है',
  'Track my order',
  'My usual',
  'Anything under ₹300',
  'Hi',
]) {
  assert.equal(isFoodRelatedPrompt(prompt), true, prompt);
}

assert.equal(isFoodRelatedPrompt('make it two', true), true);
assert.equal(isFoodRelatedPrompt('add two of those', true), true);
assert.equal(isFoodRelatedPrompt('no peanuts', true), true);
assert.equal(isFoodRelatedPrompt('how long will it take', true), true);
assert.equal(isFoodRelatedPrompt('make it two'), false);
assert.equal(isFoodRelatedReply('Binary search takes O(log n). Let me know if you want food.'), false);
assert.match(foodScopeRedirect('hinglish'), /khana chahenge/);
console.log('Food-only chat scope checks passed.');
