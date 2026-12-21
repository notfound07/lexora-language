import {it,expect} from 'vitest';
import {runText} from '../../src/index.js';

it('uses whole names in English output with either style of punctuation',()=>{
  expect(runText('Say Hello\nSay Hello!\nSay Hello Aman\nSay Hello Aman!\nmy name is Aman\nSay my name\nSay "Hello!"').output)
    .toEqual(['Hello','Hello','Hello Aman','Hello Aman','Aman','Hello!']);
});
it('keeps constants immutable in every enclosing scope',()=>{
  expect(runText('Constant city as Jaipur.\nSay city').output).toEqual(['Jaipur']);
  for(const line of ['total = 3','Set total to 9','Add 1 to total','Subtract 2 from total','Increase total by 1']){
    expect(()=>runText('Constant total as 4\nIf true\n'+line+'\nEnd')).toThrow(/constant/);
  }
  expect(()=>runText("Constant user as {city: 'Delhi'}\nSet user's city to Goa")).toThrow(/constant/);
  expect(runText("Constant items as [1]\ncopy is items\nAdd 2 to copy\nSay items").output).toEqual(['[1]']);
});

it('keeps mixed-case names and ASCII word boundaries in fast tokenization',()=>{
  expect(runText('a9_BZ is Aman\nSaY a9_BZ!\nSay "हैलो"।').output).toEqual(['Aman','हैलो']);
  expect(()=>runText('Say 2Aa')).toThrow(/Invalid number/);
});
