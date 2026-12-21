import {checkSource,createSourceFromText,Interpreter} from '../dist/index.js';
const {moduleGraph}=checkSource(createSourceFromText(
  'rows is run range with 1 along with 9000\nFor each row in rows\nBreak\nEnd'));
const engine=new Interpreter();
const samples=[];
for(let i=0;i<35;i++){
  const start=performance.now();
  engine.executeGraph(moduleGraph);
  if(i>=5)samples.push(performance.now()-start);
}
console.log('Median ms for early exit over 9000 integers:',samples.sort((a,b)=>a-b)[15].toFixed(3));
