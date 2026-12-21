import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runText} from '../../src/index.js';
it('matches first branch, skips and descends',()=>{
  expect(runText(readFileSync('examples/ranges.lex','utf8')).output).toEqual(['Perfect','8','4','2']);
});
it('evaluates the subject once, and cases lazily',()=>{
  expect(runText('Define function pick\nSay once\nReturn 2\nEnd\nMatch run pick\nWhen 2:\nSay yes!\nWhen 1 / 0\nSay no\nEnd.').output).toEqual(['once','yes']);
});
it('iterates backwards without mutating a list',()=>{
  expect(runText('items is [1,2]\nFor each x in reversed items\nSay x\nEnd\nSay items').output).toEqual(['2','1','[1, 2]']);
});
it('nests range loops and respects a shared budget',()=>{
  const code='For i from -1 to 1\nFor j from i to i\nSay j\nEnd\nEnd';
  expect(runText(code).output).toEqual(['-1','0','1']);
  expect(()=>runText(code,'a.lex',{maxLoopIterations:5})).toThrow(/limit/);
  expect(()=>runText('For i from 3 to 4 step 0\nEnd')).toThrow(/step/);
  expect(()=>runText('Match 2\nEnd')).toThrow(/When/);
  expect(()=>runText('For i from 1\nEnd')).toThrow(/from/);
});
