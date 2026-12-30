import {
  parseAssistantReply,
  formatAssistantPlainText,
  extractNameRequestConstraints,
  applyNameRequestConstraints,
} from '../src/services/gemini/babyNameAiParse';

describe('parseAssistantReply', () => {
  it('parses structured JSON replies into name cards', () => {
    const raw = JSON.stringify({
      intro: 'Here are a few calm, modern picks.',
      names: [
        {
          name: 'Aarav',
          meaning: 'Peaceful and wise',
          origin: 'Sanskrit',
          pronunciation: 'AH-rahv',
          gender: 'boy',
          note: 'Short and easy to say.',
        },
      ],
      closing: 'These stay gentle with most surnames.',
      followUp: 'Would you like more names starting with A?',
    });

    const parsed = parseAssistantReply(raw);
    expect(parsed.structured.names).toHaveLength(1);
    expect(parsed.structured.names[0].meaning).toBe('Peaceful and wise');
    expect(parsed.content).toContain('Aarav');
    expect(parsed.content).toContain('Peaceful and wise');
  });

  it('falls back to cleaned plain text when JSON is missing', () => {
    const parsed = parseAssistantReply('**Aarav** means peaceful.');
    expect(parsed.structured.names).toHaveLength(0);
    expect(parsed.content).toBe('Aarav means peaceful.');
  });

  it('reads alternate meaning keys and drops placeholder meanings', () => {
    const parsed = parseAssistantReply(
      JSON.stringify({
        intro: 'Two names.',
        names: [
          {name: 'Diya', Meaning: 'Lamp or light', origin: 'Sanskrit'},
          {name: 'Aadi', meaning: 'Meaning coming soon'},
        ],
      }),
    );

    expect(parsed.structured.names[0].meaning).toBe('Lamp or light');
    expect(parsed.structured.names[1].meaning).toBe('');
  });

  it('formats structured payloads for chat history', () => {
    const text = formatAssistantPlainText({
      intro: 'Two ideas.',
      names: [{name: 'Diya', meaning: 'Lamp'}],
      closing: '',
      followUp: 'Want girl names too?',
    });
    expect(text).toContain('1. Diya — Lamp');
  });

  it('reads starting-letter and gender constraints from informal prompts', () => {
    expect(
      extractNameRequestConstraints('give me modern girl name start with A'),
    ).toEqual({startWith: 'a', gender: 'girl'});
    expect(
      extractNameRequestConstraints('Give me modern girl names starting with A'),
    ).toEqual({startWith: 'a', gender: 'girl'});
  });

  it('drops names that do not match the requested letter or gender', () => {
    const parsed = parseAssistantReply(
      JSON.stringify({
        intro: 'A few ideas.',
        names: [
          {name: 'Aria', meaning: 'Air', gender: 'girl'},
          {name: 'Mira', meaning: 'Ocean', gender: 'girl'},
          {name: 'Aarav', meaning: 'Peaceful', gender: 'boy'},
        ],
      }),
    );
    const filtered = applyNameRequestConstraints(
      parsed,
      'give me modern girl name start with A',
    );
    expect(filtered.structured.names.map(item => item.name)).toEqual(['Aria']);
  });
});
