// Indy vessel sketches: generic wireframe side profiles keyed by vessel type.
// These are type silhouettes, never drawings of the specific ship.
(function(){
const INK='#3e2f1f';
function hull(kind){
 // common merchant/sailing hull, bow to the right, waterline y=62
 const H={
  merchant:'M24 50 L224 44 L214 74 L42 74 Q26 72 24 50 Z',
  sail:'M30 50 L218 42 L204 74 L50 74 Q30 70 30 50 Z',
  short:'M58 50 L198 44 L188 74 L72 74 Q58 72 58 50 Z',
  barge:'M30 50 L222 50 L214 72 L38 72 Z',
  war:'M22 48 L226 40 L220 72 L40 72 Q24 70 22 48 Z',
  sub:'M18 58 Q24 42 62 42 L186 42 Q232 44 234 58 Q232 72 186 72 L62 72 Q24 72 18 58 Z'
 }[kind];
 let s=`<path d="${H}"/>`;
 // wireframe frames (sections) across the hull
 const x0={merchant:40,sail:50,short:72,barge:44,war:40,sub:40}[kind],x1={merchant:210,sail:200,short:186,barge:210,war:214,sub:214}[kind];
 const top=kind==='sub'?44:50,bot=kind==='barge'?72:74;
 for(let x=x0;x<=x1;x+=22)s+=`<line x1="${x}" y1="${top}" x2="${x}" y2="${bot}" stroke-opacity=".35"/>`;
 s+=`<line x1="${kind==='sub'?34:x0-12}" y1="${kind==='barge'?60:62}" x2="${x1+10}" y2="${kind==='barge'?60:62}" stroke-opacity=".35"/>`;
 return s;
}
const mast=(x,top,base=50)=>`<line x1="${x}" y1="${base}" x2="${x}" y2="${top}"/>`;
const rect=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const funnel=(x,top,w=10,base=30)=>`<path d="M${x} ${base} L${x+2} ${top} L${x+w} ${top} L${x+w+1} ${base}"/>`;
const yards=(x,ys,w)=>ys.map((y,i)=>`<line x1="${x-w[i]}" y1="${y}" x2="${x+w[i]}" y2="${y}"/>`).join('');
const T={
 steamship:()=>hull('merchant')+rect(100,32,52,18)+rect(110,24,32,8)+funnel(122,8)+mast(70,12)+mast(182,14)+`<line x1="70" y1="40" x2="92" y2="22"/><line x1="182" y1="40" x2="162" y2="24"/>`+rect(50,44,30,6)+rect(160,44,34,6),
 liner:()=>hull('merchant')+rect(60,36,132,14)+rect(76,28,100,8)+funnel(100,6,12,28)+funnel(136,6,12,28)+mast(44,10)+mast(204,12)+'<g stroke-opacity=".5">'+Array.from({length:14},(_,i)=>rect(66+i*9,39,5,4)).join('')+'</g>',
 paddle:()=>hull('merchant')+`<circle cx="122" cy="58" r="18"/><circle cx="122" cy="58" r="3"/>`+Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return `<line x1="${122+3*Math.cos(a)}" y1="${58+3*Math.sin(a)}" x2="${122+18*Math.cos(a)}" y2="${58+18*Math.sin(a)}"/>`}).join('')+rect(100,40,44,10)+funnel(118,4,8,40)+mast(70,14)+`<path d="M96 40 L150 40 L146 22 L100 22 Z" stroke-opacity=".6"/>`,
 tanker:()=>hull('merchant')+rect(168,28,34,22)+rect(176,20,18,8)+funnel(184,6,8,28)+`<line x1="40" y1="46" x2="166" y2="46"/><line x1="40" y1="48" x2="166" y2="48"/>`+mast(60,20)+rect(96,40,16,8),
 trawler:()=>hull('short')+rect(142,34,34,16)+rect(148,26,22,8)+funnel(158,12,8,34)+mast(94,8)+`<line x1="94" y1="20" x2="130" y2="40"/><path d="M80 50 L86 32 L92 50" /><path d="M118 50 L124 32 L130 50"/>`,
 tug:()=>hull('short')+rect(108,30,42,20)+rect(114,22,30,8)+funnel(124,6,12,30)+mast(96,10)+`<line x1="60" y1="54" x2="196" y2="50" stroke-opacity=".6"/>`+rect(66,42,20,8),
 barge:()=>hull('barge')+rect(40,40,22,10)+rect(80,44,40,6)+rect(130,44,40,6)+rect(180,44,26,6),
 schooner:()=>hull('sail')+mast(92,4)+mast(152,2)+`<path d="M92 50 L92 10 L150 16 L138 48 Z" stroke-opacity=".8"/><path d="M152 50 L152 8 L206 16 L196 48 Z" stroke-opacity=".8"/><path d="M92 12 L92 46 L46 50 Z" stroke-opacity=".8"/><line x1="218" y1="42" x2="248" y2="34"/><path d="M92 12 L246 35 L186 44 Z" stroke-opacity=".6"/>`,
 ship:()=>hull('sail')+mast(80,6)+mast(132,2)+mast(184,8)+yards(80,[14,24,34],[16,20,24])+yards(132,[10,20,32],[18,22,26])+yards(184,[16,26,36],[14,18,22])+`<line x1="218" y1="42" x2="250" y2="32"/><line x1="80" y1="6" x2="132" y2="2"/><line x1="132" y1="2" x2="184" y2="8"/><line x1="184" y1="8" x2="250" y2="32" stroke-opacity=".6"/>`,
 brig:()=>hull('sail')+mast(104,4)+mast(160,6)+yards(104,[12,22,34],[18,22,26])+yards(160,[14,24,36],[16,20,24])+`<line x1="218" y1="42" x2="248" y2="34"/><line x1="104" y1="4" x2="160" y2="6"/><line x1="160" y1="6" x2="248" y2="34" stroke-opacity=".6"/><path d="M160 10 L160 46 L72 50 Z" stroke-opacity=".6"/>`,
 sloop:()=>hull('sail')+mast(130,2)+`<path d="M130 50 L130 6 L204 16 L190 48 Z" stroke-opacity=".8"/><path d="M130 8 L130 46 L60 50 Z" stroke-opacity=".8"/><line x1="218" y1="42" x2="246" y2="36"/><path d="M130 8 L244 37 L170 44 Z" stroke-opacity=".6"/>`,
 warship:()=>hull('war')+rect(100,30,50,18)+rect(108,22,34,8)+`<path d="M118 22 L124 2 L130 22"/><line x1="124" y1="2" x2="124" y2="22"/>`+funnel(154,12,10,34)+funnel(172,12,10,34)+rect(60,40,24,8)+`<line x1="84" y1="44" x2="110" y2="43"/><line x1="84" y1="46" x2="110" y2="45"/>`+rect(190,40,20,8)+`<line x1="210" y1="44" x2="228" y2="43"/>`+mast(192,20,40),
 submarine:()=>hull('sub')+rect(112,24,30,18)+`<line x1="120" y1="24" x2="120" y2="10"/><line x1="130" y1="24" x2="130" y2="14"/>`+`<line x1="90" y1="42" x2="90" y2="36"/><line x1="82" y1="36" x2="102" y2="36"/><line x1="26" y1="58" x2="8" y2="58"/><line x1="226" y1="56" x2="236" y2="48"/>`,
 aircraft:()=>`<path d="M30 50 L196 44 Q232 44 230 52 Q228 60 196 60 L42 62 Q26 60 30 50 Z"/><path d="M44 50 L34 26 L62 26 L70 48" /><path d="M100 60 L96 68 L164 66 L170 58"/><line x1="100" y1="56" x2="170" y2="54"/><circle cx="140" cy="46" r="5" stroke-opacity=".6"/><line x1="233" y1="30" x2="233" y2="72"/><line x1="226" y1="52" x2="232" y2="52"/><line x1="120" y1="62" x2="120" y2="74"/><circle cx="120" cy="77" r="3"/><line x1="46" y1="60" x2="46" y2="68"/>`+`<line x1="10" y1="80" x2="240" y2="80" stroke-opacity=".3"/>`,
 ferry:()=>hull('merchant')+rect(40,36,172,14)+rect(52,28,150,8)+funnel(150,8,10,28)+'<g stroke-opacity=".5">'+Array.from({length:17},(_,i)=>rect(46+i*10,40,6,4)).join('')+'</g>'+mast(70,14,28),
 sailgen:()=>T.schooner(),
 landing:()=>`<path d="M30 48 L190 48 L222 34 L226 70 L36 70 Z"/><line x1="190" y1="48" x2="222" y2="34"/>`+rect(40,36,22,12)+funnel(50,26,8,36)+`<line x1="24" y1="62" x2="230" y2="62" stroke-opacity=".35"/>`+Array.from({length:8},(_,i)=>`<line x1="${50+i*20}" y1="48" x2="${50+i*20}" y2="70" stroke-opacity=".35"/>`).join('')
};
const RULES=[
 [/submarine|u-boat|u boat|^u-?\d/i,'submarine'],
 [/aircraft|aeroplane|airplane|plane|flying boat|helicopter|bomber|fighter/i,'aircraft'],
 [/landing craft|lct|lcm|lcu/i,'landing'],
 [/destroyer|cruiser(?! \(merchant)|battleship|frigate|corvette|minesweeper|torpedo boat|patrol|gunboat|warship|military vessel|sloop of war|man of war|naval|escort|monitor|minelayer/i,'warship'],
 [/paddle|sidewheel|side wheel|sternwheel|stern wheel|walking beam/i,'paddle'],
 [/tanker/i,'tanker'],
 [/trawler|drifter|fishing|fisherman(?!'s fastener)|seiner|dragger|longliner|whaler|factory ship|smack/i,'trawler'],
 [/\btug\b/i,'tug'],
 [/barge|lighter|scow(?!-schooner)|hopper|pontoon|hulk/i,'barge'],
 [/ferry|roll on|ro-ro|ro\/ro|passenger/i,'ferry'],
 [/liner|cruise/i,'liner'],
 [/steam|motor vessel|merchant|coaster|collier|cargo|freighter|carrier|liberty|propeller|package freighter|supply|blockship|container|general cargo|reefer|victory ship|\bm\/?v\b|\bs\/?s\b/i,'steamship'],
 [/schooner/i,'schooner'],
 [/brigantine|\bbrig\b|snow/i,'brig'],
 [/barque|\bbark\b|full.?rigged|clipper|east indiaman|galleon|frigate|\bship\b(?! ?-)|windjammer|square/i,'ship'],
 [/sloop|cutter|yacht|ketch|yawl|sailboat|pleasure|dinghy|catamaran|launch|lugger|pinnace|pilot boat/i,'sloop'],
 [/sailing|wooden vessel|sail/i,'sailgen'],
];
const LABEL={steamship:'steamship / motor cargo vessel',liner:'passenger liner',paddle:'paddle steamer',tanker:'tanker',trawler:'fishing vessel / trawler',tug:'tug',barge:'barge / lighter',schooner:'schooner (fore-and-aft rig)',ship:'square-rigged ship / barque',brig:'brig',sloop:'sloop / cutter / yacht',warship:'warship',submarine:'submarine',aircraft:'aircraft',ferry:'ferry / passenger vessel',landing:'landing craft',sailgen:'sailing vessel (rig not recorded)'};
function kind(type,name,role,year){
 type=type||'';name=name||'';if(/famous wreck|noaa:|^other$/i.test(type))type='';
 for(const [re,k] of RULES)if(re.test(type))return k;
 if(/^(hms|uss|hmcs|sms|hmas|usns|ins|ss\s)/i.test(name)&&role===0)return 'warship';
 if(/^u-?\d+/i.test(name))return 'submarine';
 if(role===6)return 'aircraft';
 if(role===3)return 'trawler';
 if(role===0)return year&&year<1860?'ship':'warship';
 if(role===2)return year&&year<1850?'ship':'liner';
 if(role===1&&year)return year<1850?'ship':'steamship';
 return '';
}
window.vesselSketch=function(type,name,role,year){
 const k=kind(type,name,role,year);if(!k)return '';
 return `<figure class="sk"><svg viewBox="0 0 256 88" width="100%" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-label="Generic ${LABEL[k]} profile">${T[k]()}</svg><figcaption>Type sketch: ${LABEL[k]}. Generic profile for this vessel type, not a drawing of this ship.</figcaption></figure>`;
};
window.vesselImageLinks=function(name,year){
 if(!name||/^(unnamed|unknown)$/i.test(name))return '';
 const q=encodeURIComponent(name+(year?' '+year:'')+' ship');
 return `<a href="https://commons.wikimedia.org/w/index.php?search=${q}&ns6=1" target="_blank" rel="noopener">Photos (Commons)</a><a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(name+(year?' '+year:'')+' shipwreck')}" target="_blank" rel="noopener">Images</a>`;
};
})();
