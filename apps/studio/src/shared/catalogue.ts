export function catalogue(raw:string) {
  return raw.split(/[,](?!\d)|[;:\n।!?]|(?<!\bRs)\.(?=\s)|(?:\s+and\s+)/i).flatMap(part=>{
    const m=/^([\p{L}\p{M}\d][\p{L}\p{M}\d &'’.-]{0,59}?)\s*(?:–|-)?\s*(?:₹|INR\s+|Rs\.?\s+)(\d{1,7}(?:\.\d\d?)?)\.?$/iu.exec(part.trim());
    if(!m||Number(m[2])>1_000_000||/\b(under|below|budget|less than|upto|up to|within|over|from|limit|price|filter|website|shop|make|show|max|above)\b/i.test(m[1]!))return [];
    return [{name:m[1]!.trim(),price:Number(m[2]),tags:[],blurb:""}];
  }).slice(0,60).map((item,i)=>({...item,id:"product-"+(i+1)}));
}

