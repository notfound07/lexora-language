import * as vs from 'vscode';
import {Worker} from 'node:worker_threads';
import {join} from 'node:path';
import {formatSource} from '../src/tooling/format.ts';
import {completions} from '../src/tooling/completions.ts';

export function activate(context) {
  const diagnostics=vs.languages.createDiagnosticCollection('lexora');
  const jobs=new Map();
  function cancel(doc) {
    const job=jobs.get(doc);
    if(job){clearTimeout(job.timer);job.worker?.terminate();jobs.delete(doc);}
    diagnostics.delete(doc.uri);
  }
  function check(doc) {
    cancel(doc);
    if(doc.languageId!=='lexora'||doc.getText().length>262144)return;
    const job={};
    jobs.set(doc,job);
    job.timer=setTimeout(()=>{
      const worker=job.worker=new Worker(join(context.extensionPath,'check.cjs'),{workerData:doc.getText()});
      job.timer=setTimeout(()=>cancel(doc),4000);
      worker.once('error',()=>{if(jobs.get(doc)===job)cancel(doc);});
      worker.once('message',result=>{
        if(jobs.get(doc)!==job)return;
        cancel(doc);
        if(!result.error||!result.line)return;
        const range=doc.lineAt(result.line-1).range;
        diagnostics.set(doc.uri,[new vs.Diagnostic(range,result.error,vs.DiagnosticSeverity.Error)]);
      });
    },350);
  }
  context.subscriptions.push(
    vs.languages.registerDocumentFormattingEditProvider('lexora',{
      provideDocumentFormattingEdits(doc,opt){
        const text=doc.getText();
        return [vs.TextEdit.replace(new vs.Range(doc.positionAt(0),doc.positionAt(text.length)),
          formatSource(text,Math.min(8,opt.tabSize)))];
      }
    }),
    vs.languages.registerCompletionItemProvider('lexora',{
      provideCompletionItems(doc,pos){
        const {start,options}=completions(doc.getText(),doc.offsetAt(pos));
        return options.map(label=>{
          const item=new vs.CompletionItem(label,vs.CompletionItemKind.Keyword);
          item.range=new vs.Range(doc.positionAt(start),pos);
          return item;
        });
      }
    }),
    vs.workspace.onDidChangeTextDocument(e=>check(e.document)),
    vs.workspace.onDidOpenTextDocument(check),
    vs.workspace.onDidCloseTextDocument(cancel),
    {dispose(){for(const doc of jobs.keys())cancel(doc);diagnostics.dispose();}}
  );
  vs.workspace.textDocuments.forEach(check);
}
