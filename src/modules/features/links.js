/* features/links.js — 标题锚点、页内跳转与相对 Markdown 文件链接。 */
import { editor, $$, State, toast } from '../core.js';
import { relativePathParts, resolveRelativeFile } from '../io/images.js';
import { openMdFile } from '../io/workspace.js';
import { headingPlainText } from '../heading-text.js';

export function headingSlug(text){return String(text||'').trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu,'').replace(/\s+/g,'-').replace(/-+/g,'-');}
export function jumpToHeading(hash){const key=headingSlug(decodeURIComponent(String(hash||'').replace(/^#/,''))),target=$$('.heading',editor).find(h=>headingSlug(headingPlainText(h))===key);if(target){target.scrollIntoView({behavior:'smooth',block:'start'});return true;}return false;}
export async function openInternalLink(href){
  const [path,hash='']=String(href||'').split('#');if(!path)return jumpToHeading(hash);
  if(!/\.(md|markdown|txt)$/i.test(path)||(!State.workspaceRoot&&!State.dirHandle))return false;
  try{const parts=relativePathParts(path),fh=await resolveRelativeFile(path);if(await openMdFile(fh,parts.join('/'))&&hash)setTimeout(()=>jumpToHeading(hash),80);return true;}catch(e){toast('无法打开链接文件: '+(e.message||e));return true;}
}