/**
 * M-Pesa SMS parser tests — pure logic, no DB required.
 * Run: node src/tests/mpesaSmsParser.test.js
 */
import { parseMpesaSms, directionToEntryType } from '../../../shared/mpesaSmsParser.js';
import { MPESA_SMS_FIXTURES } from './fixtures/mpesaSms.js';

let passed = 0;
let failed = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
};

console.log('M-Pesa SMS parser tests\n');

for (const fx of MPESA_SMS_FIXTURES) {
  const got = parseMpesaSms(fx.sms);
  if (fx.expect === null) {
    check(`${fx.name} → null`, got === null, got ? JSON.stringify(got) : '');
    continue;
  }
  check(`${fx.name} → parses`, got !== null);
  if (!got) continue;
  for (const [key, want] of Object.entries(fx.expect)) {
    if (want === null) {
      check(`${fx.name}.${key} === null`, got[key] === null || got[key] === undefined, `got ${JSON.stringify(got[key])}`);
    } else if (typeof want === 'number') {
      check(`${fx.name}.${key} ≈ ${want}`, Math.abs((got[key] ?? NaN) - want) < 0.005, `got ${JSON.stringify(got[key])}`);
    } else {
      check(`${fx.name}.${key} === ${JSON.stringify(want)}`, got[key] === want, `got ${JSON.stringify(got[key])}`);
    }
  }
}

// Direction → entry type mapping used by the drafts importer.
check('received maps to income', directionToEntryType('received') === 'income');
check('sent maps to expense', directionToEntryType('sent') === 'expense');
check('paid maps to expense', directionToEntryType('paid') === 'expense');
check('withdrawn maps to expense', directionToEntryType('withdrawn') === 'expense');
check('airtime maps to expense', directionToEntryType('airtime') === 'expense');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
