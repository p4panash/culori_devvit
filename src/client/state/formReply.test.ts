import { describe, expect, test } from 'vitest';
import { describeResults, formResultsOf, rawText } from './formReply';

const reply = (results: object) => ({ type: 'devvit-message', data: { id: 'x', formSubmitted: { results } } });

describe('a form reply whose field type showForm does not know (§9.88)', () => {
  // STRING is 0, the protobuf default: a client that leaves defaults out,
  // or writes the enum by name, sends a field that @devvit/client's
  // getFormValues (not exported) switches past and drops.
  const shapes = [{ stringValue: 'Woody' }, { fieldType: 'STRING', stringValue: 'Woody' }];

  test.each(shapes)('the raw text survives: %o', (field) => {
    expect(rawText(formResultsOf(reply({ text: field })), 'text')).toBe('Woody');
  });

  test('a well-formed reply reads the same', () => {
    const field = { fieldType: 0, stringValue: 'Woody' };
    expect(rawText(formResultsOf(reply({ text: field })), 'text')).toBe('Woody');
  });

  test('other messages are not form replies', () => {
    expect(formResultsOf({ type: 'devvit-message', data: { id: 'x' } })).toBeUndefined();
    expect(formResultsOf({ type: 'other' })).toBeUndefined();
    expect(formResultsOf('text')).toBeUndefined();
  });
});

describe('describeResults', () => {
  test('keys, type and length, never the text', () => {
    const line = describeResults({ text: { stringValue: 'Woody' } });
    expect(line).toBe('text: keys stringValue fieldType missing stringValue string 5');
    expect(line).not.toContain('Woody');
    expect(describeResults({ text: { fieldType: 'STRING' } })).toBe(
      'text: keys fieldType fieldType "STRING" stringValue missing'
    );
    expect(describeResults(undefined)).toBe('no reply seen');
    expect(describeResults({})).toBe('results empty');
  });
});
