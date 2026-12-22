const ORIGIN = 'https://ziselsberger83-arch.github.io';
const RETAILERS = ['aldi_sued','aldi_nord','netto_de','denns'];
const PAGE_SIZE = 100;
const MAX_PAGES = 8; // Sicherheitsgrenze pro Händler
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin','Cache-Control':'public, max-age=300'}});
async function page(retailer,n,key){
  const url = new URL('https://www.prijsprofeet.de/api/v1/products');
  url.searchParams.set('retailer',retailer);
  url.searchParams.set('page_size',String(PAGE_SIZE));
  url.searchParams.set('page',String(n));
  const headers = {'Accept':'application/json','User-Agent':'HomeStock/2.4'};
  if(key)headers['X-API-Key']=key;
  const response=await fetch(url.toString(),{headers,signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  if(!Array.isArray(data.products))throw Error('Ungültige API-Antwort');
  return data;
}
async function collect(retailer,key){
  const products=[],seen=new Set();let total=null,failed=null,pages=0;
  for(let n=1;n<=MAX_PAGES;n++){
    let data;
    try{data=await page(retailer,n,key)}catch(e){failed='Seite '+n+': '+e.message;break}
    pages++;
    if(Number.isFinite(Number(data.total)))total=Number(data.total);
    let added=0;
    for(const p of data.products){
      const id=String(p.product_id||[retailer,p.name,p.valid_from,p.price].join('|'));
      if(!seen.has(id)){seen.add(id);products.push({...p,retailer:p.retailer||retailer});added++}
    }
    if(!data.products.length||data.products.length<PAGE_SIZE||total!==null&&n*PAGE_SIZE>=total||added===0)break;
  }
  return {retailer,total,loaded:products.length,pages,status:failed?'error':'ok',message:failed,complete:!failed&&total!==null&&products.length>=total,products};
}
export default {async fetch(request,env){
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(origin&&origin!==ORIGIN)return json({error:'Origin nicht erlaubt'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin'}});
  if(request.method!=='GET')return json({error:'Methode nicht erlaubt'},405);
  if(url.pathname==='/')return json({app:'HomeStock',status:'Server funktioniert',version:'2.4',endpoints:['/angebote','/angebote/alle']});
  if(url.pathname!=='/angebote'&&url.pathname!=='/angebote/alle')return json({error:'Pfad nicht gefunden'},404);
  if(!env.PRIJS_PROFEET_API_KEY&&url.pathname==='/angebote/alle')return json({error:'Secret PRIJS_PROFEET_API_KEY fehlt'},503);
  const retailers=url.pathname==='/angebote'?['aldi_sued']:RETAILERS;
  const settled=await Promise.all(retailers.map(r=>collect(r,env.PRIJS_PROFEET_API_KEY)));
  const products=settled.flatMap(s=>s.products);
  const sources=settled.map(({products,...rest})=>rest);
  const partial=sources.some(s=>!s.complete);
  if(!products.length)return json({error:'Keine Händlerdaten abrufbar',sources,partial:true},502);
  if(url.pathname==='/angebote')return json({total:sources[0].total??products.length,page:1,page_size:PAGE_SIZE,products,retailer_filter:null,sources,partial});
  return json({total:products.length,products,sources,partial,note:partial?'Mindestens ein Händler unvollständig; siehe sources.':'Alle gemeldeten Angebotsseiten geladen.'});
}};
