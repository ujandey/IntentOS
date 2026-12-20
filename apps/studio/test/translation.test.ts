import {jsonEnvelope} from "../../../shared/jsonEnvelope";
import {it,expect} from "vitest";
import {concepts,translate} from "../../../shared/translation";
import {manualBrief} from "../src/intent/manual";
import {questionsFor,applyAnswer} from "../src/shared/questions";
import {makeApp,waitFor} from "./helpers";
import {unzipSync,strFromU8} from "fflate";

it("only unwraps complete JSON fences",()=>{
  const fenced="```json\n[]\n```";
  expect(jsonEnvelope(fenced)).toBe("[]");
  expect(jsonEnvelope("untrusted "+fenced)).toBe("untrusted "+fenced);
});
it("retains native-language shop decisions",()=>{
  for(const raw of ["আমার দোকানের জন্য অ্যাপ চাই","मेरी दुकान के लिए ऐप चाहिए"]){
    const b=manualBrief(raw,{id:"test",revision:0});
    const q=questionsFor(b)[0]!;
    expect(q.id).toBe("purpose");
    expect(applyAnswer(b,q,"2","user").constraints[0]?.text).toContain("credit ledger");
  }
});
it("keeps open terms scoped to matching evidence",()=>{
  const raw="Do not blur, but bind axes to the same scale";
  const mapped=translate(raw,[],[{term:"Shared scale",quote:"bind axes to the same scale",check:"Both charts use identical tick marks"},{term:"Blur",quote:"blur",check:"Edges are soft"}]);
  expect(mapped.map(m=>m.term)).toEqual(["Shared scale"]);
});
it("reviews survive brief edits, dismissed concepts stay out of engineering instructions",async()=>{
  const s=await makeApp();
  try{
    const raw="Build a game with ambient occlusion";
    const id=(await s.call("POST","/api/projects",{raw})).json().project.id;
    const url="/api/projects/"+id;
    await s.call("POST",url+"/interpret",{raw,mode:"manual"});
    const p=await waitFor(()=>s.store.get(id),p=>p.state==="ready");
    const term=concepts(p.brief!)[0]!.term;
    for(const value of ["accept","dismiss"]){
      const current=await s.store.get(id);
      const r=await s.call("POST",url+"/review",{kind:"concept",term,value,version:current.version});
      expect(r.json().project.reviews[0].decision).toBe(value);
    }
    const v=(await s.store.get(id)).version;
    const updated=await s.call("PUT",url+"/brief",{baseVersion:v,title:"Caverns"});
    expect(updated.json().project.reviews[0].decision).toBe("dismiss");
    const zip=unzipSync((await s.call("GET",url+"/export.zip")).res.rawPayload);
    expect(strFromU8(zip["ENGINEERING.md"]!)).not.toContain(term);
  }finally{await s.app.close()}
});

