import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeSelection } from './analyze';
import { Dictionary } from './cedict';
import { formatDefinition, normalizeNumbered, numberedToMarked, syllableToMarked } from './pinyin';

let dict: Dictionary;

beforeAll(() => {
  dict = new Dictionary(readFileSync(new URL('../../public/dict/cedict.txt', import.meta.url), 'utf8'));
});

describe('pinyin conversion', () => {
  it.each([
    ['ma1', 'mā'],
    ['shi4', 'shì'],
    ['hao3', 'hǎo'],
    ['lu:4', 'lǜ'],
    ['nu:3', 'nǚ'],
    ['gou3', 'gǒu'],
    ['gui4', 'guì'],
    ['liu2', 'liú'],
    ['de5', 'de'],
    ['Shi2', 'Shí'],
    ['er2', 'ér'],
    ['r5', 'r'],
    ['C', 'C'],
  ])('%s → %s', (input, expected) => {
    expect(syllableToMarked(input)).toBe(expected);
  });

  it('converts multi-syllable readings', () => {
    expect(numberedToMarked('xue2 sheng5')).toBe('xué sheng');
  });

  it('formats cross-references and measure words in definitions', () => {
    expect(formatDefinition('CL:家[jia1],個|个[ge4]')).toBe('measure word: 家[jiā],個|个[gè]');
    expect(formatDefinition('used in 道行[dao4 heng2]')).toBe('used in 道行[dào héng]');
    expect(formatDefinition('to like (Tw)')).toBe('to like (Tw)');
  });

  it('normalizes readings from different sources', () => {
    expect(normalizeNumbered('Lu:4 de0')).toBe('lv4 de5');
  });
});

describe('Dictionary', () => {
  it('finds simplified and traditional forms', () => {
    expect(dict.lookup('绿').some((e) => e.pinyin === 'lu:4')).toBe(true);
    expect(dict.lookup('綠').some((e) => e.pinyin === 'lu:4')).toBe(true);
  });

  it('ranks variant-only entries last', () => {
    const entries = dict.lookup('女');
    expect(entries[0].pinyin).toBe('nu:3');
    expect(entries.at(-1)!.definitions[0]).toMatch(/variant of/);
  });

  it('segments by longest dictionary match', () => {
    const text = '他去银行了';
    expect(dict.segment(text).map(([s, e]) => text.slice(s, e))).toEqual(['他', '去', '银行', '了']);
  });
});

describe('analyzeSelection', () => {
  it('gives the reading in context and the word around a character', () => {
    const text = '他去银行了';
    const result = analyzeSelection(dict, text, 3, 4);
    expect(result?.kind).toBe('character');
    if (result?.kind !== 'character') return;
    expect(result.focus.readings[0].spoken).toBe('háng');
    expect(result.focus.entries[0].pinyin).toBe('hang2');
    expect(result.context?.text).toBe('银行');
    expect(result.context?.entries[0].definitions.join('/')).toMatch(/bank/);
    expect(result.allReadings[0].groups.map((g) => g.pinyin)).toEqual(['hang2', 'heng2', 'xing2']);
  });

  it('shows tone changes for 一 and 不', () => {
    const yi = analyzeSelection(dict, '我是一个学生', 2, 3);
    expect(yi?.kind === 'character' && yi.focus.readings[0]).toMatchObject({
      spoken: 'yí',
      spokenTone: 2,
      citation: 'yī',
      citationTone: 1,
    });
    const bu = analyzeSelection(dict, '不是', 0, 1);
    expect(bu?.kind === 'character' && bu.focus.readings[0]).toMatchObject({ spoken: 'bú', citation: 'bù' });
  });

  it('counts a reading that differs only by neutral tone as a match', () => {
    const result = analyzeSelection(dict, '我是学生', 2, 4);
    expect(result?.kind).toBe('word');
    if (result?.kind !== 'word') return;
    expect(result.focus.matchingCount).toBeGreaterThan(0);
    expect(result.focus.entries[0].definitions.join('/')).toMatch(/student/);
  });

  it('breaks a longer highlight into words and skips punctuation', () => {
    const text = '我喜欢学习中文。';
    const result = analyzeSelection(dict, text, 0, text.length);
    expect(result?.kind).toBe('phrase');
    if (result?.kind !== 'phrase') return;
    expect(result.text).toBe('我喜欢学习中文');
    expect(result.words.map((w) => w.text)).toEqual(['我', '喜欢', '学习', '中文']);
  });

  it('returns null when nothing Chinese is highlighted', () => {
    expect(analyzeSelection(dict, 'hello 你好', 0, 5)).toBeNull();
  });

  it('handles characters outside the Basic Multilingual Plane', () => {
    const result = analyzeSelection(dict, '𠀀我', 2, 3);
    expect(result?.text).toBe('我');
  });
});
