import { toast, $$, $, escapeHtml } from './core.js';
import { loadMermaid } from './blocks.js';

/* ============================================================
   精简 TeX 渲染器（子集：希腊字母/运算符、分式、根号、上下标）
   ============================================================ */
export const TEX_GREEK={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',varpi:'π',rho:'ρ',varrho:'ρ',sigma:'σ',varsigma:'ς',tau:'τ',upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'};
export const TEX_OPS={times:'×',div:'÷',cdot:'·',cdots:'⋯',ldots:'…',vdots:'⋮',ddots:'⋱',pm:'±',mp:'∓',timesbar:'⨱',ne:'≠',neq:'≠',le:'≤',leq:'≤',ge:'≥',geq:'≥',ll:'≪',gg:'≫',approx:'≈',equiv:'≡',cong:'≅',sim:'∼',propto:'∝',infty:'∞',sum:'∑',prod:'∏',int:'∫',oint:'∮',partial:'∂',nabla:'∇',forall:'∀',exists:'∃',emptyset:'∅',in:'∈',notin:'∉',ni:'∋',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',cup:'∪',cap:'∩',setminus:'∖',wedge:'∧',vee:'∨',neg:'¬',to:'→',rightarrow:'→',leftarrow:'←',leftrightarrow:'↔',Rightarrow:'⇒',Leftarrow:'⇐',Leftrightarrow:'⇔',mapsto:'↦',uparrow:'↑',downarrow:'↓',langle:'⟨',rangle:'⟩',lceil:'⌈',rceil:'⌉',lfloor:'⌊',rfloor:'⌋',deg:'°',prime:'′',circ:'∘',bullet:'•',star:'⋆',ast:'∗',oplus:'⊕',otimes:'⊗',odot:'⊙',sqrt:'√',overline:'',underline:'',cdotp:'·',colon:':',mid:'|',parallel:'∥',perp:'⊥',angle:'∠',triangle:'△',because:'∵',therefore:'∴',pmb:'',mathcal:'',mathrm:'',mathbf:'',mathit:'',mathsf:'',mathtt:'',mathbb:'',text:'',operatorname:'',frac:'',dfrac:'',tfrac:'',binom:'',tbinom:'',dbinom:'',left:'',right:'',big:'',Big:'',bigg:'',Bigg:'',displaystyle:'',textstyle:'',limits:'',hat:'',bar:'',vec:'',dot:'',tilde:'',ddot:'',acute:'',grave:'',breve:'',check:''};
export const MathEngine={katex:null,loading:false,failed:false};
export let _offlineWarned=false;
export function offlineWarn(lib){
  if(_offlineWarned)return;_offlineWarned=true;
  toast('离线/CDN 不可用，'+lib+' 使用内置精简渲染，联网后刷新可获得完整效果',4000);
}
export function loadKatex(){
  if(MathEngine.katex)return Promise.resolve();
  if(MathEngine.loading)return MathEngine._loadPromise||Promise.resolve();
  if(MathEngine.failed)return Promise.reject(new Error('KaTeX failed'));
  // 与 loadMermaid 一致：明确离线时不发请求（内置精简渲染已可用），也不弹 CDN 失败提示
  if(navigator.onLine===false)return Promise.reject(new Error('offline'));
  MathEngine.loading=true;
  MathEngine._loadPromise=new Promise((resolve,reject)=>{
    const link=document.createElement('link');link.rel='stylesheet';
    link.href='https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
    link.onerror=()=>{MathEngine.failed=true;MathEngine.loading=false;offlineWarn('公式');reject(new Error('KaTeX CSS failed'));};
    document.head.appendChild(link);
    const s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
    s.onload=()=>{MathEngine.katex=window.katex;MathEngine.loading=false;
      $$('.math-inline,.math-block').forEach(mb=>{const tex=mb.dataset.tex;const out=$('.math-out',mb);if(tex&&out)out.innerHTML=renderMath(tex,mb.classList.contains('math-block')||mb.classList.contains('math-block-inline'));});
      resolve();
    };
    s.onerror=()=>{MathEngine.failed=true;MathEngine.loading=false;offlineWarn('公式');reject(new Error('KaTeX failed'));};
    document.head.appendChild(s);
  });
  return MathEngine._loadPromise;
}
export function renderMath(rawTex,displayMode){
  if(MathEngine.katex){try{return MathEngine.katex.renderToString(rawTex,{throwOnError:false,displayMode:!!displayMode});}catch(e){}}
  const stash=[];const hold=h=>{stash.push(h);return '\u0003'+(stash.length-1)+'\u0004';};
  let t=escapeHtml(rawTex);
  t=t.replace(/\\left\s*([.()[\]|\\])/g,'$1').replace(/\\right\s*([.()[\]|\\])/g,'$1');
  // \text{...} 保持正体
  t=t.replace(/\\(?:text|mathrm|operatorname)\s*\{([^{}]*)\}/g,(_,x)=>hold('<span style="font-style:normal">'+x+'</span>'));
  // \frac{a}{b}
  for(let i=0;i<8;i++){
    const n=t.replace(/\\(?:dfrac|tfrac|frac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,(_,a,b)=>hold('<span class="md-mfrac"><span>'+a+'</span><span>'+b+'</span></span>'));
    if(n===t)break;t=n;
  }
  // \binom{a}{b}
  t=t.replace(/\\(?:dbin|tbin|bin)?om\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,(_,a,b)=>hold('<span class="md-mfrac" style="font-size:.85em"><span>(<span>'+a+'</span>)</span><span>(<span>'+b+'</span>)</span></span>'));
  // \sqrt{x}, \sqrt[n]{x}
  for(let i=0;i<4;i++){
    const n=t.replace(/\\sqrt\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g,(_,x)=>hold('√<span class="md-mroot">'+x+'</span>'));
    if(n===t)break;t=n;
  }
  t=t.replace(/\\sqrt\s*([A-Za-z0-9])/g,'√$1');
  // 重音符号 \hat{x}
  t=t.replace(/\\(hat|bar|vec|dot|tilde|ddot)\s*\{([^{}]*)\}/g,(_,k,x)=>{
    const map={hat:['̂'],bar:['̄'],vec:['⃗'],dot:['̇'],tilde:['̃'],ddot:['̈']};return hold(x+'<span>'+map[k][0]+'</span>');
  });
  // 上标 / 下标 ^{...}、^x
  for(let i=0;i<6;i++){
    const n=t
      .replace(/\^\{([^{}]*)\}/g,(_,x)=>hold('<sup>'+x+'</sup>'))
      .replace(/_\{([^{}]*)\}/g,(_,x)=>hold('<sub>'+x+'</sub>'))
      .replace(/\^(\S)/g,(_,x)=>hold('<sup>'+x+'</sup>'))
      .replace(/_(\S)/g,(_,x)=>hold('<sub>'+x+'</sub>'));
    if(n===t)break;t=n;
  }
  // 命名的命令
  t=t.replace(/\\([a-zA-Z]+)/g,(m,c)=>{
    if(c in TEX_GREEK)return TEX_GREEK[c];
    if(c in TEX_OPS)return TEX_OPS[c];
    if(/^(bf|it|rm|sf|tt|cal|frak|scr)$/.test(c))return '';
    return m;
  });
  t=t.replace(/\\([{}| ,;!#%&])/g,'$1').replace(/~/g,' ');
  t=t.replace(/\u0003(\d+)\u0004/g,(_,i)=>stash[+i]);
  return t;
}
