// One-time source migration. Prettier's TS parser supplies ranges without regenerating code.
import fs from 'node:fs/promises';
import {parsers} from 'prettier/plugins/typescript';
for(const file of await fs.readdir('src/studio')) {
  if(!/\.(tsx|ts)$/.test(file)||['i18n.ts','types.ts'].includes(file))continue;
  const target='src/studio/'+file, source=await fs.readFile(target,'utf8'), ast=await parsers.typescript.parse(source,{filepath:file}), edits=[];
  function walk(node,parent) {
    if(!node||typeof node!=='object')return;
    if(node.type==='CallExpression'&&node.callee?.name==='t')return;
    if(node.type==='TaggedTemplateExpression'&&node.tag?.name==='t')return;
    if(node.type==='JSXText'&&/[\u3400-\u9fff]/.test(node.value)) {
      const text=node.value.trim().replace(/\s+/g,' '); edits.push([node.range[0],node.range[1],`{t(${JSON.stringify(text)})}`]); return;
    }
    if(node.type==='Literal'&&typeof node.value==='string'&&/[\u3400-\u9fff]/.test(node.value)) {
      if(parent?.key===node&&!parent.computed)return;
      const call=`t(${JSON.stringify(node.value)})`;
      edits.push([node.range[0],node.range[1],parent?.type==='JSXAttribute'?`{${call}}`:call]); return;
    }
    if(node.type==='TemplateLiteral'&&node.quasis.some(q=>/[\u3400-\u9fff]/.test(q.value.cooked||'')))edits.push([node.range[0],node.range[0],'t']);
    for(const key of Object.keys(node)) {
      if(['loc','range','tokens','comments'].includes(key))continue;
      const value=node[key]; if(Array.isArray(value))value.forEach(v=>walk(v,node)); else if(value&&typeof value==='object')walk(value,node);
    }
  }
  walk(ast,null);
  if(!edits.length)continue;
  let next=source;for(const [start,end,replacement]of edits.sort((a,b)=>b[0]-a[0]))next=next.slice(0,start)+replacement+next.slice(end);
  if(!source.includes('from "./i18n"')&&!source.includes("from './i18n'"))next=`import {t} from './i18n';\n`+next;
  await fs.writeFile(target,next);
}
