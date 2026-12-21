/* io/image-input.js — 惰性图片选择器与启动时选择器挂载。 */
import { readImageInsert } from '../paste.js';
import { ensureFileInput } from './file-open.js';

export let imgInput=null;
export function ensureImgInput(){
  if(imgInput)return imgInput;
  imgInput=document.createElement('input');
  imgInput.type='file';imgInput.accept='image/*';imgInput.style.display='none';
  document.body.appendChild(imgInput);
  imgInput.addEventListener('change',()=>{const f=imgInput.files[0];if(f)readImageInsert(f);});
  return imgInput;
}
/* 由 app-init 在启动阶段调用：文件/图片选择器都是惰性创建的，仍需在首次交互前挂到 body。 */
export function bootstrapFileInputs(){ensureFileInput();ensureImgInput();}
export function pickImage(){ensureImgInput();imgInput.value='';imgInput.click();}