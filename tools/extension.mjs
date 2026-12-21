import {build} from 'esbuild';
import {readFileSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const pkg=JSON.parse(readFileSync('vscode/package.json'));
const {version}=JSON.parse(readFileSync('package.json'));
assert.equal(pkg.version,version);
const stage=resolve('desktop/build/vsix');
const out=resolve('releases/v'+version+'-preview/Lexora-'+version+'.vsix');
mkdirSync(resolve(out,'..'),{recursive:true});
mkdirSync(stage+'/extension',{recursive:true});
for(const file of ['package.json','language.json','grammar.json']){
  JSON.parse(readFileSync('vscode/'+file));
  copyFileSync('vscode/'+file,stage+'/extension/'+file);
}
await build({entryPoints:['vscode/extension.mjs','vscode/check.mjs'],platform:'node',format:'cjs',bundle:true,
  external:['vscode'],target:'node18',outExtension:{'.js':'.cjs'},outdir:stage+'/extension'});
writeFileSync(stage+'/extension.vsixmanifest',`<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="${pkg.name}" Version="${version}" Publisher="${pkg.publisher}"/>
<DisplayName>Lexora</DisplayName><Description>${pkg.description}</Description><Categories>Programming Languages</Categories>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${pkg.engines.vscode}"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`);
writeFileSync(stage+'/[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="cjs" ContentType="application/javascript"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>`);
rmSync(out,{force:true});
execFileSync('zip',['-q','-r',out,'extension','extension.vsixmanifest','[Content_Types].xml'],{cwd:stage});
console.log(out);
