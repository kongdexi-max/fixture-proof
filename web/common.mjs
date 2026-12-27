// The project and CSV never supply markup. Only authored fragments and
// escaped strings can enter the page templates.
export function esc(value){
  const chars={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  return String(value).replace(/[&<>"']/g,c=>chars[c]);
}
const paths={
  next:'M4 12H20 M13 5L20 12L13 19',prev:'M20 12H4 M11 5L4 12L11 19',
  up:'M5 19L19 5M6 5H19V18',down:'M12 3V15M6 9L12 15L18 9M4 16V20H20V16',
  restart:'M4 4V10H10M4 10A8.4 8.4 0 1 1 5 17',ok:'M4 12L10 18L20 6',
  plus:'M12 4V20M4 12H20',x:'M5 5L19 19M19 5L5 19',open:'M6 9L12 15L18 9',
  file:'M5 3H14L19 8V21H5ZM14 3V8H19M9 12H15M9 16H14',
  browse:'M3 6H10L12 8H21V19H3ZM3 11H21',
};
export const icon=(name,n=22)=>`<svg aria-hidden="true" class="icon" width="${n}" height="${n}" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
export const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const nums=n=>Array.from({length:n},(_,i)=>i+1);
export const optional=(condition,code)=>condition?code:'';
export function download(name,body,type){
  const url=URL.createObjectURL(new Blob([body],{type}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
