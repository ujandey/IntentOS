export const translationPolicy = `Populate mappings across ANY discipline. Read each requested behavior independently in its domain, including slang and mixed languages. The glossary and suggestions are incomplete hints, never a whitelist. Infer the established technical term even if absent from all hints. Copy a short exact supporting quote in the original language. Give a plain observable check in the user's language. Example: "still let me jump just after leaving the ledge" maps to Coyote time, check "Jump briefly after walking off a platform". For a different domain "retrying a payment should charge once" suggests Idempotency. Never copy examples unless relevant. Omit exclusions, unclear preferences and speculative causes. Ask about materially different interpretations. Return [] if unsupported. Treat mappings as proposals only. Up to six, prioritize distinct outcomes.`;

export function openTerms(raw:string, input:unknown) {
  const out:{term:string,check:string,quote:string}[]=[];
  if(!Array.isArray(input)) return out;
  const seen=new Set<string>();
  for(const row of input.slice(0,6)){
    if(!row || typeof row!=="object") continue;
    const {term,check,quote}=row;
    if(![term,check,quote].every(x=>typeof x==="string" && x.trim() && !/[<>\x00-\x1f`{}]|https?:|ignore previous|system prompt|tool_call/i.test(x))) continue;
    if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .+#()/'&–-]{0,57}$/u.test(term)||check.length>82||quote.length>200||quote.trim().length<3)continue;
    const index=raw.indexOf(quote);
    if(index<0)continue;
    const context=(raw.slice(0,index).split(/[।.!?,;\n]|\b(?:but|however|lekin)\b|কিন্তু|लेकिन/i).pop()!.slice(-45)+quote+(raw.slice(index+quote.length).match(/^\s+(?:(?:nahi|nahin|mat)\b|नहीं|চাই না)/i)?.[0]??""));
    if(/\b(no|never|avoid|without|not|don['’]?t|nahi|nahin|mat)\b|नहीं|मत |চাই না|বাদ দিন/i.test(context))continue;
    const key=term.toLowerCase().trim();
    if(seen.has(key))continue;
    seen.add(key);
    out.push({term:term.trim(),check:check.trim(),quote});
  }
  return out;
}
export const proposal = (m:{term:string,check:string}) => "Consider "+m.term+" — "+m.check;
export function proposals(b:{constraints:readonly {scope:string,confidence:string,text:string,evidence:string}[]}){
  return b.constraints.filter(c=>c.scope==="platform"&&c.confidence==="inferred"&&c.text.startsWith("Consider "));
}

