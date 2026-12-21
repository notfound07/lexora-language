import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
const {Lexer,SentenceNormalizer,Parser,Interpreter,createSourceFromText,checkSource,LEXORA_VERSION} =
  await import(pathToFileURL(path.resolve(process.argv[2] || 'dist','index.js')));
const source=createSourceFromText(Array.from({length:320},(_,i)=>'Remember value'+i+' as '+i+' plus 5 times 3').join('\n'),'bench.lex');
const lexer=new Lexer(), normalizer=new SentenceNormalizer(), parser=new Parser();
const tokens=lexer.tokenize(source), lines=normalizer.normalize(tokens);
const graph=checkSource(createSourceFromText('items is an empty list\nRepeat 800 times\nAdd 7 to items\nEnd','list.lex')).moduleGraph;
const interpreter=new Interpreter();
const measure=(fn,n)=>{
  for(let j=0;j<5;j++) fn();
  const samples=[];
  for(let j=0;j<9;j++){
    const start=performance.now();
    for(let i=0;i<n;i++)fn();
    samples.push((performance.now()-start)/n);
  }
  return +samples.sort((a,b)=>a-b)[4].toFixed(3);
};
console.log(JSON.stringify({version:LEXORA_VERSION,node:process.version,arch:process.arch,
  lexer:measure(()=>lexer.tokenize(source),30),normalize:measure(()=>normalizer.normalize(tokens),12),
  parse:measure(()=>parser.parse(lines,'bench.lex'),15),check:measure(()=>checkSource(source),8),
  append:measure(()=>interpreter.executeGraph(graph),3)}));

