/* CRB site finder. Load the directory only when someone opens it. */
// Remember the last pages opened on any CRB site, for the launcher (apps/launcher/).
try{const k='crb.recent',p=location.pathname.replace(/index\.html$/,'');const r=JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x.p!==p);r.unshift({p,t:document.title.replace(/\s+[—–-]\s+CRB$/,''),d:Date.now()});localStorage.setItem(k,JSON.stringify(r.slice(0,12)))}catch{}
(() => {
  const header = document.querySelector('.wrap > header,main > header,header.site');
  if (!header || header.querySelector('.crb-find')) return;
  const make = (tag, cls, label) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (label != null) node.textContent = label;
    return node;
  };
  const labels = {
    en:['Find','Search all sites','All','Saved','Save','Remove','Close','No matches. Try a shorter search.','Use the stars to save shortcuts here.','Try again','Menu','Storage is unavailable. Favorites last until reload.'],
    tr:['Bul','Tüm sitelerde ara','Tümü','Kaydedilenler','Kaydet','Kaldır','Kapat','Sonuç yok. Daha kısa bir arama deneyin.','Kısayolları yıldızla kaydedin.','Tekrar dene','Menü','Kayıt alanı kapalı. Favoriler yenilenince silinir.'],
    de:['Suche','Alle Seiten durchsuchen','Alle','Favoriten','Speichern','Entfernen','Schließen','Keine Treffer. Kürzer suchen.','Mit dem Stern speicherst du Favoriten.','Erneut versuchen','Menü','Speicher gesperrt. Favoriten gelten nur bis zum Neuladen.'],
    fr:['Trouver','Rechercher sur tous les sites','Tout','Favoris','Ajouter','Retirer','Fermer','Aucun résultat.','Utilisez les étoiles pour enregistrer vos favoris.','Réessayer','Menu','Stockage indisponible. Favoris temporaires.'],
    es:['Buscar','Buscar en todos los sitios','Todo','Favoritos','Guardar','Quitar','Cerrar','Sin resultados.','Usa las estrellas para guardar favoritos.','Reintentar','Menú','Almacenamiento no disponible. Favoritos temporales.']
  };
  const words = () => labels[document.documentElement.lang.split('-')[0]] || labels.en;
  const button = make('button','crb-find');
  button.type='button';
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-keyshortcuts','Control+k Meta+k');
  const menu=make('button','crb-menu');
  menu.type='button';
  menu.setAttribute('aria-expanded','false');
  const controls=make('div','crb-actions');
  controls.append(button,menu);
  const logo=header.querySelector('.logo');
  if (!logo) return;
  logo.after(controls);
  header.classList.add('crb-header');
  function label(){
    button.textContent=words()[0];button.title=words()[1]+' (Ctrl + K)';
    menu.textContent=words()[10];
  }
  label();
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  function expand(on){header.classList.toggle('crb-expanded',on);menu.setAttribute('aria-expanded',String(on))}
  menu.onclick=()=>expand(!header.classList.contains('crb-expanded'));
  const box=make('dialog','crb-finder');
  const bar=make('div','crb-tools'), input=make('input','crb-query'), close=make('button','crb-dismiss','×');
  input.type='search';input.autocomplete='off';input.spellcheck=false;
  bar.append(input,close);
  const groups=make('div','crb-groups'),list=make('div','crb-matches'),note=make('div','crb-status');
  note.setAttribute('role','status');
  box.append(bar,groups,list,note);close.onclick=()=>box.close();
  box.onclick=e=>{if(e.target===box){const r=box.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close()}};
  const key='crb.bookmarks.1';
  let catalog,group='',favorite=new Set(),temp=false,busy=false;
  const fold=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
  function restore(){
    if(temp)return;
    try{const values=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(values))favorite=new Set(values)}catch{temp=true}
  }
  function draw(){
    const tokens=fold(input.value).split(/\s+/).filter(Boolean);
    let matches=catalog.filter(e=>(!group||(group==='*'?favorite.has(e[2]):e[0]===group))&&tokens.every(t=>e[4].includes(t)));
    if(tokens.length)matches.sort((a,b)=>Number(fold(b[1]).startsWith(tokens[0]))-Number(fold(a[1]).startsWith(tokens[0])));
    list.replaceChildren();list.scrollTop=0;
    for(const [section,title,path] of matches){
      const row=make('div','crb-match'), link=make('a','crb-destination'),star=make('button','crb-star');
      link.href=path;
      link.append(make('span','crb-name',title),make('span','crb-section',section));
      link.onclick=()=>box.close();
      function paint(){
        const saved=favorite.has(path);
        star.textContent=saved?'★':'☆';star.setAttribute('aria-pressed',String(saved));
        star.setAttribute('aria-label',(saved?words()[5]:words()[4])+' '+title);
      }
      paint();
      star.onclick=()=>{
        restore();if(favorite.has(path))favorite.delete(path);else favorite.add(path);
        try{localStorage.setItem(key,JSON.stringify([...favorite]))}catch{temp=true}
        if(group==='*'){const idx=[...list.children].indexOf(row);draw();(list.children[idx]?.lastChild||list.lastChild?.lastChild||input).focus()}
        else {paint();if(temp)note.textContent=words()[11]}
      };
      row.append(link,star);list.append(row);
    }
    if(!matches.length)list.append(make('p','crb-empty',group==='*'&&!favorite.size?words()[8]:words()[7]));
    note.textContent=temp?words()[11]:matches.length+' / '+catalog.length+'     ·     ↑ ↓     Enter     Esc';
  }
  async function open(query=''){
    if(busy||box.open||document.querySelector('dialog[open],#crb-intro'))return;
    expand(false);restore();input.value=String(query);group='';
    box.setAttribute('aria-label',words()[1]);input.placeholder=words()[1];input.setAttribute('aria-label',words()[1]);close.setAttribute('aria-label',words()[6]);
    if(!box.isConnected)document.body.append(box);
    box.showModal();input.focus();groups.replaceChildren();list.replaceChildren();note.textContent='…';
    busy=true;
    try{
      if(!catalog){
        const res=await fetch('/apps/directory.json?v=1');
        if(!res.ok)throw Error();
        catalog=(await res.json()).filter(x=>/^\/(?!\/)/.test(x[2])).map(x=>[...x,fold(x.join(' '))]);
      }
      for(const name of ['', '*',...new Set(catalog.map(x=>x[0]))]){
        const chip=make('button','crb-chip',name==='*'?'★ '+words()[3]:name||words()[2]);
        chip.setAttribute('aria-pressed',String(name===group));
        chip.onclick=()=>{group=name;for(const b of groups.children)b.setAttribute('aria-pressed',String(b===chip));draw()};
        groups.append(chip);
      }
      draw();
    }catch{const retry=make('button','crb-chip',words()[9]);retry.onclick=()=>{box.close();open(input.value)};list.append(retry);note.textContent='Offline?'}
    finally{busy=false}
  }
  button.onclick=()=>open();document.addEventListener('crb:search',e=>open(e.detail||''));
  input.oninput=()=>{if(catalog)draw()};
  box.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();box.close();return}
    if(e.key==='Enter'&&e.target===input){e.preventDefault();list.querySelector('a')?.click()}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();const links=[...list.querySelectorAll('a')],i=links.indexOf(document.activeElement);
    (links[i+(e.key==='ArrowDown'?1:-1)]||input).focus();
  });
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!document.querySelector('#crb-intro,dialog[open]')){e.preventDefault();open()}
    if(e.key==='Escape'&&header.classList.contains('crb-expanded')){expand(false);menu.focus()}
  });
})();

/* Local list filters never submit queries to a server. */
(() => {
  const panel=document.querySelector('[data-crb-filter]');
  if(!panel)return;
  const list=document.querySelector(panel.dataset.crbFilter);
  if(!list)return;
  const field=document.createElement('input'),counter=document.createElement('div');
  field.type='search';field.className='crb-filter';field.autocomplete='off';
  counter.className='crb-counter';counter.setAttribute('role','status');
  panel.append(field,counter);
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
  const scope=panel.dataset.label;
  const translated={
    apps:['Search apps and tools','Apps und Tools suchen','Uygulama ve araç ara','Rechercher des applications','Buscar aplicaciones'],
    tools:['Search features','Funktionen suchen','Özellik ara','Rechercher une fonction','Buscar funciones'],
    docs:['Search documentation','Anleitungen suchen','Belge ara','Rechercher un guide','Buscar documentación']
  };
  function update(){
    const idx=['en','de','tr','fr','es'].indexOf(document.documentElement.lang);
    field.placeholder=translated[scope][idx]||translated[scope][0];
    field.setAttribute('aria-label',field.placeholder);
    const words=normalize(field.value).trim().split(/\s+/).filter(Boolean);
    let count=0;
    for(const node of list.children){
      const text=normalize(node.textContent+' '+(node.dataset.key||''));
      node.hidden=!words.every(w=>text.includes(w));if(!node.hidden)count++;
    }
    counter.textContent=count+' / '+list.children.length;counter.hidden=words.length===0;
  }
  new MutationObserver(update).observe(list,{childList:true,subtree:true,characterData:true});
  field.oninput=update;update();
})();
