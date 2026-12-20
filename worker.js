const ORIGIN = 'https://ziselsberger83-arch.github.io';
const RETAILERS = ['aldi_sued', 'aldi_nord', 'netto_de', 'denns'];
const LABELS = {aldi_sued:'Aldi Süd',aldi_nord:'Aldi Nord',netto_de:'Netto',denns:'Denns BioMarkt'};
const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {status,headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS','Cache-Control':'public, max-age=300',...extra}});
async function getRetailer(retailer, key) {
  const url = new URL('https://www.prijsprofeet.de/api/v1/products');
  url.searchParams.set('retailer', retailer);
  url.searchParams.set('page_size','100');
  const headers = {'Accept':'application/json','User-Agent':'HomeStock/2.3'};
  if (key) headers['X-API-Key'] = key;
  const response = await fetch(url.toString(), {headers});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.products)) throw new Error('Ungültiges API-Format');
  return {retailer, label:LABELS[retailer], total:data.total ?? data.products.length, products:data.products.map(p=>({...p,retailer:p.retailer||retailer})), page_size:data.page_size||100};
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && origin !== ORIGIN) return json({error:'Origin nicht erlaubt'},403);
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS'}});
    if (request.method !== 'GET') return json({error:'Methode nicht erlaubt'},405);
    if (url.pathname === '/') return json({app:'HomeStock',status:'Server funktioniert',version:'2.3',endpoints:['/angebote','/angebote/alle']});
    if (url.pathname === '/angebote') {
      try { const result=await getRetailer('aldi_sued',env.PRIJS_PROFEET_API_KEY); return json({total:result.total,page:1,page_size:result.page_size,products:result.products,retailer_filter:null}); }
      catch(e) { return json({error:'Aldi Süd konnte nicht geladen werden',detail:e.message},502); }
    }
    if (url.pathname === '/angebote/alle') {
      if (!env.PRIJS_PROFEET_API_KEY) return json({error:'Secret PRIJS_PROFEET_API_KEY fehlt'},503);
      const settled = await Promise.allSettled(RETAILERS.map(r=>getRetailer(r,env.PRIJS_PROFEET_API_KEY)));
      const sources = settled.map((r,i)=>r.status==='fulfilled'?{retailer:RETAILERS[i],status:'ok',total:r.value.total,loaded:r.value.products.length}:{retailer:RETAILERS[i],status:'error',message:r.reason.message});
      const products = settled.filter(r=>r.status==='fulfilled').flatMap(r=>r.value.products);
      if (!products.length) return json({error:'Keine Händlerdaten abrufbar',sources},502);
      return json({total:products.length,products,sources,partial:sources.some(s=>s.status==='error'),note:'Erste Seite mit maximal 100 Produkten je Händler; keine vollständige Marktabdeckung.'});
    }
    return json({error:'Pfad nicht gefunden'},404);
  }
};
