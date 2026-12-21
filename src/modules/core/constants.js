/* core/constants.js — 应用常量、调试日志与平台判定。 */

/* 版本号宏：发版时与 neutralino.config.json 的 version 一同修改；下载地址由版本号推导 */
export const APP_VERSION='2.9.61';
export const APP_REPO='https://github.com/YCG1995/MarkEditor',APP_SITE='https://md.ycgi.top';
export const APP_RELEASE=APP_REPO+'/releases/tag/v'+APP_VERSION;
/* 调试日志开关：生产环境保持 false，需要诊断时本地改为 true */
export const DEBUG=false;
export const log=(...a)=>{if(DEBUG)console.info('[MarkEditor]',...a);};
export const warnLog=(...a)=>{if(DEBUG)console.warn('[MarkEditor]',...a);};
export const isMac=navigator.userAgentData?.platform?/mac/i.test(navigator.userAgentData.platform):/Mac|iPhone|iPad/.test(navigator.platform);
export const DEFAULT_SETTINGS={
  image:{mode:'copy',directory:'assets',path:'relative'},
  markdown:{emoji:true,autoDraft:true,autoSave:true,staticMarkers:false,eol:'lf'},
  sidebar:{allFiles:false,order:{}},
  appearance:{fontSize:16,lineHeight:1.7,fontFamily:'',pageWidth:null},
  export:{paper:'A4',orientation:'portrait',fontSize:10.5,imageWidth:100,margin:64,frontMatter:false,header:'',footer:''},
  plugins:{}
};
export const EMPTY_IMAGE_SRC='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';