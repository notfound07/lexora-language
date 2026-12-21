import { createStandardRegistry } from '../standard-library/stdlib.js';

export const phrases = [
  'Say ', 'Remember ', 'Constant ', 'If ', 'Otherwise', 'End', 'For each ',
  'For number from 1 to 10', 'Repeat 3 times', 'Match ', 'When ', 'While ',
  'Until ', 'Continue', 'Break', 'Define function ', 'Return ', 'function taking x returning ',
  'function named ', 'Run ', 'Import ', 'run read file with ', 'run http request with ',
  'run query database with ',
  ...createStandardRegistry().listAll().map(op => 'run '+op.name+(op.params.length?' with ':''))
];

export function completions(source: string, cursor: number, choices = phrases) {
  const prefix = source.slice(0,cursor).split('\n').pop() ?? '';
  const call = /\brun\s+[\w ]*$/i.exec(prefix);
  const fragment = call?.[0] ?? prefix.match(/\w+$/)?.[0] ?? '';
  const names = Array.from(source.matchAll(/^\s*(?:remember |constant )?([a-z_]\w*)\s+(?:is |as |[=])/gim),m=>m[1]!);
  const functions = Array.from(source.matchAll(/^\s*(?:define|create) (?:a )?function (?:called )?(.+?)(?: with | that accepts |$)/gim),m=>'run '+m[1]);
  const options = [...new Set([...functions,...names,...choices])]
    .filter(item=>item.toLowerCase().startsWith(fragment.toLowerCase()));
  return {start:cursor-fragment.length, options};
}
