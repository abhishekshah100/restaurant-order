import { describe, expect, it } from 'vitest';
import { fillLegal, parseLegal, type LegalValues } from '@/lib/legalText';

const NONE: LegalValues = {
  restaurant: null,
  phone: null,
  company: null,
  address: null,
  email: null,
};

describe('parseLegal', () => {
  it('reads headings, joined paragraphs and lists', () => {
    const text = [
      'Intro line one',
      'and two.',
      '',
      '## What we keep',
      '- Your name',
      '- Your phone,',
      '  for codes',
      '* Your orders',
      'After the list.',
      '',
      '',
      '## Last',
    ].join('\r\n');
    expect(parseLegal(text)).toEqual([
      { kind: 'paragraph', text: 'Intro line one and two.' },
      { kind: 'heading', text: 'What we keep' },
      { kind: 'list', items: ['Your name', 'Your phone, for codes', 'Your orders'] },
      { kind: 'paragraph', text: 'After the list.' },
      { kind: 'heading', text: 'Last' },
    ]);
  });

  it('is nothing for an empty text, and keeps a "#" that is not a heading', () => {
    expect(parseLegal('  \n\n')).toEqual([]);
    expect(parseLegal('#1 dish')).toEqual([{ kind: 'paragraph', text: '#1 dish' }]);
  });
});

describe('fillLegal', () => {
  const blocks = parseLegal(
    [
      'Orders from {restaurant}.',
      '',
      '## Contact',
      '{restaurant}: call {phone}.',
      '',
      'Restova: {company}, {email}. Not a {fill-in}.',
      '',
      '## Rights',
      '- Ask {restaurant}',
      '- Write to {email}',
    ].join('\n'),
  );

  it('fills every value it has', () => {
    const filled = fillLegal(
      blocks,
      { restaurant: 'Spice Route', phone: '+977 1', company: 'R Ltd', address: null, email: 'p@r' },
      'the restaurant',
    );
    expect(filled).toEqual([
      { kind: 'paragraph', text: 'Orders from Spice Route.' },
      { kind: 'heading', text: 'Contact' },
      { kind: 'paragraph', text: 'Spice Route: call +977 1.' },
      { kind: 'paragraph', text: 'Restova: R Ltd, p@r. Not a {fill-in}.' },
      { kind: 'heading', text: 'Rights' },
      { kind: 'list', items: ['Ask Spice Route', 'Write to p@r'] },
    ]);
  });

  it('names no restaurant and leaves out what has no value, headings left empty too', () => {
    expect(fillLegal(blocks, NONE, 'the restaurant')).toEqual([
      { kind: 'paragraph', text: 'Orders from the restaurant.' },
      { kind: 'heading', text: 'Rights' },
      { kind: 'list', items: ['Ask the restaurant'] },
    ]);
  });
});
