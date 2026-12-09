import test from 'node:test';
import assert from 'node:assert/strict';
import { matchKitchenIngredients } from './pantryDemo';

test('matchKitchenIngredients classifies exact pantry match as Ready to Cook', () => {
  const results = matchKitchenIngredients([
    'Tomatoes',
    'Scotch Bonnet',
    'Onions',
    'Long-grain Rice',
    'Ripe Plantain',
  ]);

  const jollof = results.find((r) => r.dish.id === 'jollof-dodo');
  assert.ok(jollof);
  assert.equal(jollof.tier, 'Ready to Cook');
  assert.equal(jollof.matchPercent, 100);
});

test('matchKitchenIngredients classifies single-missing swappable item as Possible with Substitutions', () => {
  const results = matchKitchenIngredients([
    'Egusi Seeds',
    'Palm Oil',
    'Crayfish',
    'Scotch Bonnet',
  ]);

  const egusi = results.find((r) => r.dish.id === 'egusi-ugu');
  assert.ok(egusi);
  assert.equal(egusi.tier, 'Possible with Substitutions');
  assert.deepEqual(egusi.missing, ['Ugu Leaves']);
  assert.equal(egusi.substitutionNotes.length, 1);
});

test('matchKitchenIngredients classifies partial ingredient overlap as Almost There', () => {
  const results = matchKitchenIngredients(['Catfish', 'Onions']);
  const peppersoup = results.find((r) => r.dish.id === 'catfish-peppersoup');
  assert.ok(peppersoup);
  assert.equal(peppersoup.tier, 'Almost There');
});
