/* 偏好设置与主题清单：只依赖 core，不依赖菜单/命令注册。 */
import { $, $$, State, DEFAULT_SETTINGS, saveSettings, applyAppearance, lsRemove, toast } from '../core.js';
import { saveDraft } from '../io/drafts.js';
import { renderMermaidBlock } from '../block-build.js';
import { emit } from '../events.js';
import { renderPluginSettings, applyPluginSettingsPanel } from '../plugins/settings-ui.js';
import { renderAiSettings, commitAiSettingsForm } from '../ai/ai-runtime.js';

export const THEMES=[['github-light','GitHub Light'],['github-dark','GitHub Dark'],['night','Night'],['newsprint','Newsprint'],['pixyll','Pixyll']];
export function setTheme(name){
  State.theme=name;document.documentElement.dataset.theme=name;saveDraft();emit('view:refresh');
  if(window.mermaid){$$('.mermaid-block').forEach(b=>renderMermaidBlock(b));}
}

export function openSettings(){
  const s=State.settings,a=s.appearance||{};
  $('#set-img-mode').value=s.image.mode;$('#set-img-dir').value=s.image.directory;$('#set-img-path').value=s.image.path;
  $('#set-emoji').checked=s.markdown.emoji;$('#set-autodraft').checked=s.markdown.autoDraft!==false;$('#set-autosave').checked=s.markdown.autoSave!==false;
  $('#set-editor-fs').value=Number(a.fontSize)||16;$('#set-editor-lh').value=Number(a.lineHeight)||1.7;$('#set-editor-font').value=a.fontFamily||'';
  $('#set-paper').value=s.export.paper;$('#set-orient').value=s.export.orientation;$('#set-font-size').value=s.export.fontSize;
  $('#set-img-width').value=s.export.imageWidth;$('#set-margin').value=s.export.margin;$('#set-frontmatter').checked=s.export.frontMatter;
  $('#set-header').value=s.export.header;$('#set-footer').value=s.export.footer;
  renderPluginSettings();
  renderAiSettings();
  $('#settings-modal').classList.add('show');
}

export function commitSettings(){
  const prev=State.settings||{};
  State.settings={
    ...prev,
    image:{mode:$('#set-img-mode').value,directory:$('#set-img-dir').value.trim()||'assets',path:$('#set-img-path').value},
    // 保留 P1-H 等模块写入的 markdown 子项（如 eol），设置弹窗只覆盖自己负责的字段。
    markdown:{...(prev.markdown||{}),emoji:$('#set-emoji').checked,autoDraft:$('#set-autodraft').checked,autoSave:$('#set-autosave').checked},
    appearance:{fontSize:Math.max(12,Math.min(24,+$('#set-editor-fs').value||16)),lineHeight:Math.max(1.2,Math.min(2.4,+$('#set-editor-lh').value||1.7)),fontFamily:$('#set-editor-font').value.trim()},
    export:{paper:$('#set-paper').value,orientation:$('#set-orient').value,fontSize:+$('#set-font-size').value||10.5,imageWidth:+$('#set-img-width').value||100,margin:+$('#set-margin').value||64,frontMatter:$('#set-frontmatter').checked,header:$('#set-header').value,footer:$('#set-footer').value},
    ai:{provider:($('#set-ai-provider')&&$('#set-ai-provider').value)||'custom',baseUrl:(($('#set-ai-base')&&$('#set-ai-base').value)||'').trim(),model:(($('#set-ai-model')&&$('#set-ai-model').value)||'').trim()},
    plugins:{...(prev.plugins||{})}
  };
  commitAiSettingsForm();
  applyPluginSettingsPanel();
  saveSettings();applyAppearance();
  if(!State.settings.markdown.autoDraft){lsRemove('me-draft');}
  if(!State.settings.markdown.autoSave){clearTimeout(State.autoSaveTimer);}
  $('#settings-modal').classList.remove('show');
  toast('设置已保存');
}
