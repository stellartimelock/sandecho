function pack(s){
  const h=hostOf(url(s));
  const host=h&&S.hosts[h];
  const id=S.hosts[s.id];
  const hostViews=!!(host&&Object.values(host.d||{}).some(v=>v&&v[0]>0));
  const base=hostViews?host:(id||host);
  if(!base)return null;
  const countries=(host&&host.countries&&Object.keys(host.countries).length)?host.countries:(id&&id.countries)||{};
  return Object.assign({},base,{countries:countries,places:(id&&id.places)||[],pages:(id&&id.pages)||[]});
}
function cn(c){
  if(!c)return "Unknown";
  try{return (cn.d||(cn.d=new Intl.DisplayNames(["en"],{type:"region"}))).of(c)||c}catch(e){return c}
}
function flag(c){
  if(!/^[A-Z]{2}$/.test(c||""))return "";
  return String.fromCodePoint.apply(null,[...c].map(ch=>0x1F1E6+ch.charCodeAt(0)-65))+" ";
}
function gbar(n,max){return '<span class="gbar" role="img" aria-label="'+n+' views"><i style="width:'+Math.max(2,Math.round(n/max*100))+'%"></i></span>'}
function geo(s){
  const o=pack(s);if(!o)return "";
  const countries=Object.entries(o.countries||{}).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,12);
  const places=(o.places||[]).filter(p=>p.views>0).slice().sort((a,b)=>b.views-a.views).slice(0,12);
  const pages=(o.pages||[]).filter(p=>p.views>0).slice().sort((a,b)=>b.views-a.views).slice(0,8);
  if(!countries.length&&!places.length)return "";
  const max=Math.max.apply(null,[1].concat(countries.map(x=>x[1]),places.map(x=>x.views)));
  const rows=places.length?places.map(p=>"<tr><td>"+flag(p.country)+esc(cn(p.country))+"</td><td>"+esc(p.region||"\u2014")+"</td><td>"+esc(p.city||"\u2014")+"</td><td class=\"num\">"+p.views+"</td><td>"+gbar(p.views,max)+"</td></tr>").join(""):countries.map(x=>"<tr><td>"+flag(x[0])+esc(cn(x[0]))+"</td><td>\u2014</td><td>\u2014</td><td class=\"num\">"+x[1]+"</td><td>"+gbar(x[1],max)+"</td></tr>").join("");
  const pageRows=pages.length?"<p class=\"nt\">Pages</p><table class=\"geot\"><tbody>"+pages.map(p=>"<tr><td>"+esc(p.path)+"</td><td class=\"num\">"+p.views+"</td></tr>").join("")+"</tbody></table>":"";
  const top=countries[0]?esc(cn(countries[0][0]))+" "+countries[0][1]:"";
  return "<details class=\"geo\"><summary>Locations \u00b7 "+top+"</summary><table class=\"geot\"><thead><tr><th>Country</th><th>Region</th><th>City</th><th>Views</th><th></th></tr></thead><tbody>"+rows+"</tbody></table>"+pageRows+"<p class=\"nt\">Last 30 days. Country is from Cloudflare Web Analytics. Region and city are from the page beacon. No IP addresses are stored.</p></details>";
}
function geoOverview(){
  const tot={};
  D.sites.forEach(s=>{const o=pack(s);if(!o)return;Object.entries(o.countries||{}).forEach(([c,n])=>{if(n>0)tot[c]=(tot[c]||0)+n})});
  const rows=Object.entries(tot).sort((a,b)=>b[1]-a[1]).slice(0,12);
  if(!rows.length)return "";
  const max=rows[0][1]||1;
  return "<div class=\"t ov geo\"><h3>Views by country</h3><table class=\"geot\"><thead><tr><th>Country</th><th>Views</th><th></th></tr></thead><tbody>"+rows.map(x=>"<tr><td>"+flag(x[0])+esc(cn(x[0]))+"</td><td class=\"num\">"+x[1]+"</td><td>"+gbar(x[1],max)+"</td></tr>").join("")+"</tbody></table><p class=\"nt\">Last 30 days across tracked sites. Open a site card for region and city when that site sends the beacon.</p></div>";
}
