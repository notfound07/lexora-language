import {describe,it,expect} from 'vitest';
import {runText,runCli,LexoraError} from '../../src/index.js';

describe('runtime budgets, traces and compatibility',()=>{
  it('retains independent values through large appends, closure capture and iteration',()=>{
    const result=runText([
      'items is [{score: 1}]','copy is items','For each entry in items',
      "Set entry's score to 7",'Add entry to items','End',
      'Say items','Say copy','Repeat 20000 times','Add 2 to items','End',
      'Say the length of items'
    ].join('\n'),'load.lex',{maxLoopIterations:21000});
    expect(result.output[0]).toContain('7');
    expect(result.output[1]).not.toContain('7');
    expect(result.output[2]).toBe('20002');
    expect(result.profile.loops).toBe(20001);
  });
  it('cancels from a trace listener, including nested execution',()=>{
    const controller=new AbortController(),events:number[]=[];
    expect(()=>runText('Repeat 1000 times\nSay 1\nEnd','cancel.lex',{
      signal:controller.signal,trace:e=>{
        events.push(e.span.start.line);
        if(events.length===3)controller.abort();
      }
    })).toThrow(/cancelled/);
    expect(events).toEqual([1,2,2]);
  });
  it('bounds output, text growth, unsafe range endpoints, empty loops and time',()=>{
    expect(()=>runText('Say long','a.lex',{maxOutput:3})).toThrow(/Output limit/);
    expect(()=>runText('Repeat 40 times\nEnd','a.lex',{maxSteps:10})).toThrow(/step limit/);
    expect(()=>runText('Say 1','a.lex',{timeoutMs:0})).toThrow(/timed out/);
    expect(()=>runText('word is x\nRepeat 30 times\nword is word joined with word\nEnd')).toThrow(/Text exceeds/);
    expect(()=>runText('bound is 9007199254740991 plus 1\nSay run range with bound, bound')).toThrow(/safe integers/);
  });
  it('keeps Lexora call frames and source lines in nested errors',()=>{
    const code='Define function fail\nReturn 1 / 0\nEnd\nDefine function outer\nReturn run fail\nEnd\nSay run outer';
    try{runText(code,'stack.lex');expect.fail('Division should fail');}
    catch(e){
      expect(e).toBeInstanceOf(LexoraError);
      expect((e as LexoraError).format()).toMatch(/stack.lex:2:[\s\S]+at fail \(stack.lex:5:[\s\S]+at outer \(stack.lex:7:/);
    }
  });
  it('reports CLI counts to stderr and keeps program output independent',()=>{
    const messages:string[]=[],output:string[]=[];
    const streams={stdout:(s:string)=>output.push(s),stderr:(s:string)=>messages.push(s)};
    expect(runCli(['run','examples/ranges.lex','--profile','--trace'],streams)).toBe(0);
    expect(output).toEqual(['Perfect','8','4','2']);
    expect(messages[0]).toContain('ranges.lex:1:1');
    expect(JSON.parse(messages.at(-1)!)).toMatchObject({loops:5,modules:1});
    expect(runCli(['run','examples/ranges.lex','--max-steps=1'],streams)).toBe(1);
    expect(runCli(['run','examples/ranges.lex','--timeout-ms=-1'],streams)).toBe(3);
  });
  it('allows bounded streaming without holding a second output buffer',()=>{
    let n=0;
    const result=runText('Repeat 1000 times\nSay yes\nEnd','stream.lex',{captureOutput:false,output:()=>n++});
    expect(n).toBe(1000);expect(result.output).toEqual([]);
  });
});
