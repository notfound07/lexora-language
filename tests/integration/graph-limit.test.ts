import { it, expect } from 'vitest';
import { runText, createSourceFromText } from '../../src/index.js';
it('stops recursive module chains before the JS stack is exhausted',()=>{
  let n=0;
  const source='Import leaf from "more.lex"';
  const resolve=()=>({canonicalPath:String(n++),displayPath:'level'+n+'.lex'});
  expect(()=>runText(source,'start.lex',{moduleResolver:{
    rootDir:'.',resolveEntry:resolve,resolveImport:resolve,
    readSource:(_,name)=>createSourceFromText(source,name)
  }})).toThrow(/64 levels/);
  expect(n).toBe(65);
});
