import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runText} from '../../src/index.js';
it('composes a named function and closure, then maps a list',()=>{
  expect(runText(readFileSync('examples/callbacks.lex','utf8')).output).toEqual(['[3, 5, 7]','[1, 2, 3]']);
});
it('returns independent captured environments and accepts named arguments',()=>{
  expect(runText('Define function adder with x\nReturn function taking y returning x plus y\nEnd\na is run adder with 2\nb is run adder with 5\nSay run a with y: 8\nSay run b with 3').output).toEqual(['10','8']);
});
it('combines fixed, optional and rest parameters',()=>{
  expect(runText('Define function collect with first, remaining items\nReturn items\nEnd\nSay run collect with 1\nSay run collect with 1,2,3').output).toEqual(['[]','[2, 3]']);
  expect(()=>runText('Define function wrong with remaining items, first\nEnd')).toThrow(/last/);
});
it('validates anonymous function parameters, arity and errors',()=>{
  expect(runText('f is function taking x and y returning x plus y\nSay run f with 2,3').output).toEqual(['5']);
  expect(()=>runText('f is function taking x returning x\nSay run f with 1, 2')).toThrow(/expects/);
  expect(()=>runText('f is function named missing')).toThrow(/missing/);
  expect(()=>runText('f is function taking x and x returning x')).toThrow(/already/);
});
it('separates arguments in English without consuming logical and or quoted text',()=>{
  const source=[
    'Define function report with first and second',
    'Say first','Say second','End',
    'Run report with true and false along with true',
    'Say run maximum with 7 along with 3',
    'words is "left along with right"',
    'Run report with words along with second: 8',
    'Run report with Hello ALONG WITH Aman',
    'Say run maximum with 1, 3'
  ].join('\n');
  expect(runText(source).output).toEqual(['false','true','7','left along with right','8','Hello','Aman','3']);
  expect(()=>runText('Run maximum with 1 along with')).toThrow(/argument after/);
});
