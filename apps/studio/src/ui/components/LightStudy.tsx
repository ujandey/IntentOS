import {useState} from "react";

// Fixed illustration for comparing cues. No scene or shader is evaluated.
export function LightStudy(){
  const [bounce,setBounce]=useState(false);
  const [contact,setContact]=useState(false);
  return <figure style={{maxWidth:320,margin:"12px 0"}}>
    <svg viewBox="0 0 320 168" role="img" aria-label="Sphere in a room with a red wall">
      <defs>
        <radialGradient id="study-ball" cx=".7" cy=".25" r=".8">
          <stop stopColor="#fff"/><stop offset="1" stopColor="#888b8c"/>
        </radialGradient>
        <linearGradient id="study-reflection">
          <stop stopColor="#ee513d" stopOpacity=".55"/><stop offset=".6" stopColor="#ee513d" stopOpacity="0"/>
        </linearGradient>
        <radialGradient id="study-contact">
          <stop stopColor="#241310" stopOpacity=".8"/><stop offset="1" stopColor="#241310" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <path fill="#dddcd7" d="M0 0h320v168H0z"/>
      <path fill="#b9babb" d="M80 109h240v59H0z"/>
      <path fill="#bc392e" d="M0 0h80v109L0 168z"/>
      <ellipse cx="156" cy="132" rx="74" ry="10" fill="#575452" opacity=".25"/>
      {contact&&<ellipse cx="128" cy="132" rx="48" ry="13" fill="url(#study-contact)"/>}
      <circle cx="128" cy="88" r="44" fill="url(#study-ball)"/>
      {bounce&&<circle cx="128" cy="88" r="44" fill="url(#study-reflection)"/>}
    </svg>
    <figcaption>Compare the illustration. These settings only change this preview.</figcaption>
    <label><input type="checkbox" checked={bounce} onChange={e=>setBounce(e.target.checked)}/> Reflected wall colour</label>
    <label><input type="checkbox" checked={contact} onChange={e=>setContact(e.target.checked)}/> Darker contact shadow</label>
  </figure>
}
