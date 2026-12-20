import { advise, decisions, terms } from "./advisor";
import { openTerms, proposals } from "./openTerms";
import { retrieve } from "./retrieval";

export type Mapping = { term:string; check:string; quote:string };
export type Review = {term:string; decision:"accept"|"dismiss"};
const disciplines: [RegExp,string,string[],string][] = [
  [/audio|music|voice|sound|dynamic range/i,"Audio",["Web Audio","FFmpeg"],"Check processing latency and clipping."],
  [/light|occlusion|shadow|render|reflection|bloom|3d|shader|field of view/i,"Graphics",["Three.js","WebGL"],"Profile GPU time on target hardware."],
  [/game|player|jump|physics|kinematic|difficulty/i,"Game development",["Godot","Three.js"],"Test input latency on target devices."],
  [/database|payment|server|tenant|idempoten|transaction|auth|queue|rate limit|indexing/i,"Backend",["PostgreSQL","Workers"],"Storage and server operations may incur fees."],
  [/scroll|website|browser|layout|loading|optimistic ui|accessibility/i,"Web",["HTML","CSS","DOM"],"Test on a low-memory phone."],
  [/video|grading|motion blur|speed ramp/i,"Video",["FFmpeg"],"Measure encode time and disk use."],
];
export function clauses(raw:string) {
  return raw.slice(0,4000).split(/[.!?;\n।]|,\s+|\b(?:but|however|and then|lekin)\b|लेकिन|কিন্তু/iu)
    .map(x=>x.trim()).filter(Boolean).slice(0,32);
}
const key=(s:string)=>s.toLowerCase().trim();
export function translate(raw:string,answers:string[]=[],mappings:Mapping[]=[]) {
  const atoms=clauses(raw);
  const a=advise(raw,answers);
  const candidates=new Map<string,Mapping & {basis:string}>();
  for(const hit of a.hits){
    if(hit.reason==="option" || (a.question?.id==="scroll" && /scroll/i.test(hit.name)))continue;
    const confirmed=answers.includes(hit.name);
    const quote=atoms.find(x=>terms(x).some(h=>h.name===hit.name));
    if(!quote&&!confirmed)continue;
    candidates.set(key(hit.name),{term:hit.name,quote:quote??"",check:hit.action,basis:confirmed?"choice":hit.reason});
  }
  for(const m of openTerms(raw,mappings)){
    if(answers.some(x=>/scroll/i.test(x)) && /scroll/i.test(m.term) && !answers.includes(m.term))continue;
    if(!candidates.has(key(m.term)))candidates.set(key(m.term),{...m,basis:"model"});
  }
  for(const atom of atoms){
    if(/\b(no|avoid|not|without|never|remove|disable|don't|nahi|mat)\b|नहीं|নয়|চাই না/i.test(atom))continue;
    for(const r of retrieve(atom,4)){
      const k=key(r.name);
      if(!k.includes(" ")||!key(atom).includes(k)||candidates.has(k)||k.length>58||/scroll/i.test(k))continue;
      if(!a.explicit.some(t=>key(t)===k))continue;
      candidates.set(k,{term:r.name,quote:atom,check:"Confirm the intended behavior and define a reproducible example.",basis:"mention"});
    }
  }
  return [...candidates.values()].slice(0,12).map(m=>{
    const source=retrieve(m.term,5).find(r=>key(r.name)===key(m.term));
    const related=disciplines.filter(([re])=>re.test(m.term+" "+m.quote));
    const primary=related[0];
    const alternatives=[...candidates.values()].filter(x=>x.quote===m.quote&&x.term!==m.term).map(x=>x.term);
    return {...m,domain:primary?.[1]??source?.domain??"Needs review",domains:related.map(x=>x[1]),
      explanation:m.check,alternatives,uncertainty:m.basis==="choice"?"selected":m.basis==="named"||m.basis==="mention"?"check scope":"hypothesis",
      implementation:m.basis==="mention"?"Clarify before implementation":m.check,
      technologies:primary?.[2]??[],cost:primary?.[3]??"Unknown until platform selection",
      acceptance:m.check,source:source?.source??null};
  });
}
type BriefLike={raw:string;constraints:readonly {scope:string;confidence:string;text:string;evidence:string}[];avoid:readonly {text:string}[]};
export function concepts(b:BriefLike,reviews:Review[]=[]){
  const mappings=proposals(b).map(c=>{
    const [term="",...check]=c.text.slice(9).split(" — ");
    return {term,quote:c.evidence,check:check.join(" — ")};
  });
  return translate(b.raw,decisions(b),mappings).map(m=>({...m,
    decision:b.avoid.some(c=>key(c.text).includes(key(m.term)))?"excluded":reviews.find(r=>r.term===m.term)?.decision??(m.basis==="choice"?"selected":"pending")
  }));
}

