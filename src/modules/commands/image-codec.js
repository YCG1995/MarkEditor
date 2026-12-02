/* 源码模式图片标记编解码：data URI 在大文档里替换为 <image:n> 标记，切换源码时保持偏移可逆。 */
export const ImageMarkers={list:[],segments:[]};
export function encodeImages(md){
  ImageMarkers.list=[];ImageMarkers.segments=[];let out='',last=0;
  md.replace(/!\[([^\]]*)\]\((data:image\/[^)\s]+)\)/g,(m,alt,data,index)=>{
    if(data.length<=2048)return m;out+=md.slice(last,index);const i=ImageMarkers.list.length,replacement='!['+alt+'](<image:'+i+'>)',displayStart=out.length;
    ImageMarkers.list.push(data);out+=replacement;ImageMarkers.segments.push({canonicalStart:index,canonicalEnd:index+m.length,displayStart,displayEnd:displayStart+replacement.length});last=index+m.length;return m;
  });
  out+=md.slice(last);return out;
}
export function canonicalToDisplayOffset(offset){
  let delta=0;for(const s of ImageMarkers.segments){if(offset<s.canonicalStart)break;if(offset<=s.canonicalEnd)return offset-s.canonicalStart<(s.canonicalEnd-s.canonicalStart)/2?s.displayStart:s.displayEnd;delta+=(s.displayEnd-s.displayStart)-(s.canonicalEnd-s.canonicalStart);}return offset+delta;
}
export function decodeProjection(display){
  let out='',last=0;const segments=[];display.replace(/!\[([^\]]*)\]\(<image:(\d+)>\)/g,(m,alt,i,index)=>{const data=ImageMarkers.list[+i];if(!data)return m;out+=display.slice(last,index);const replacement='!['+alt+']('+data+')',canonicalStart=out.length;out+=replacement;segments.push({displayStart:index,displayEnd:index+m.length,canonicalStart,canonicalEnd:canonicalStart+replacement.length});last=index+m.length;return m;});out+=display.slice(last);
  const map=offset=>{let delta=0;for(const s of segments){if(offset<s.displayStart)break;if(offset<=s.displayEnd)return offset-s.displayStart<(s.displayEnd-s.displayStart)/2?s.canonicalStart:s.canonicalEnd;delta+=(s.canonicalEnd-s.canonicalStart)-(s.displayEnd-s.displayStart);}return offset+delta;};return {text:out,map};
}
export function decodeImages(md){return decodeProjection(md).text;}