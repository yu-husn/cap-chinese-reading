'use strict';

const TOPIC_GROUPS = [
  {name:'我和自己',topics:[['品格處世','修養、誠信、責任與價值抉擇，連結處世態度與職業倫理。'],['學習職涯','學習方法、專業養成、自我探索、生涯選擇與終身學習。'],['文學人生','文學閱讀、創作、生命體悟與情感記憶。']]},
  {name:'我和他人',topics:[['人際溝通','親情、友情、同理、表達、說服、協商與團隊合作。'],['領導管理','治國用人、人才辨識、組織運作、決策與領導智慧。'],['社會議題','公平正義、性別、勞動、公共事務與社會變遷。']]},
  {name:'我和環境',topics:[['生活產業','飲食、民俗、地方記憶、消費、商業、觀光與產業發展。'],['藝術工藝','藝術、設計、建築、匠人經驗、技術傳承與創意實踐。'],['自然永續','自然觀察、生態、土地、海洋、資源利用與永續生活。'],['科技媒體','科學知識、科技應用、人工智慧、媒體識讀與資訊判斷。']]}
];
const TOPICS = TOPIC_GROUPS.flatMap(g => g.topics.map(t => t[0]));
const KNOWLEDGE_DEFS = [
  ['字音辨識','字詞讀音、同音異音、多音字與聲調辨識。'],
  ['字形辨識','錯別字、形近字與正確用字。'],
  ['字詞語義','實詞虛詞、詞義辨析、古今詞義與語境中的字義。'],
  ['成語運用','成語意義、適用情境與詞語選填。'],
  ['語法句構','詞性、句型、語病、贅詞與語法結構。'],
  ['修辭表達','修辭概念、語氣、感官描寫與表達方式辨識。'],
  ['篇章組織','文句排序、段落銜接、關聯詞與篇章組合。'],
  ['應用文書','書信、題辭、稱謂、禮儀與應用文格式。'],
  ['國學文學','作家作品、文體、典故、文化常識與文學知識。'],
  ['標點格式','標點、引號、書名號及文字書寫格式。']
];
const KNOWLEDGE_TOPICS = KNOWLEDGE_DEFS.map(t=>t[0]);
const FILTER_TOPICS = [...TOPICS,...KNOWLEDGE_TOPICS];
const TYPE_NAMES = {knowledge:'語文知識題',reading:'閱讀理解題',all:'全部題目'};
const categoryFor = r => r.questionType==='knowledge' ? r.knowledgeCategory : r.category;
const EXAM_NAMES = {'4y':'四技二專','2y':'二技'};
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalized = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-TW');
const graphemeSegmenter = typeof Intl.Segmenter==='function' ? new Intl.Segmenter('zh-TW',{granularity:'grapheme'}) : null;
const collator = new Intl.Collator('zh-Hant-TW');
const STORE_KEY = 'tvet-chinese-reading-bookmarks-v1';
let database = null, readings = [], exams = new Map(), questions = new Map(), saved = new Set(), currentResults = [];
let solutionsByRecord = new Map(), answerSources = new Map();
let page = 1, toastTimer, searchTimer;
const HIDDEN_ISSUES = new Set(['防災教育','原住民族教育','能源教育']);
const ISSUE_NAMES = () => (database?.curriculumIssues?.items || []).filter(name=>!HIDDEN_ISSUES.has(name));
let popularByKey = new Map();
const expandedPopularGroups = new Set();
const state = {type:'reading',exam:'all',year:'all',q:'',sort:'newest',topics:new Set(),tags:new Set(),issues:new Set(),popular:new Set(),language:'all',form:'all',scope:'all',question:'',saved:false,view:'cards'};
try {const stored=JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); if(Array.isArray(stored)) saved=new Set(stored.filter(x=>typeof x==='string'));} catch {}

function questionLabel(r){return r.start === r.end ? `第 ${r.start} 題` : `第 ${r.start}–${r.end} 題`;}
function pageLabel(r){return r.page === r.pageEnd ? `PDF 第 ${r.page} 頁` : `PDF 第 ${r.page}–${r.pageEnd} 頁`;}
function sourceFor(r){return exams.get(`${r.year}-${r.exam}`);}
function pdfLink(r){const s=sourceFor(r);return s.pdfUrl.endsWith('.zip') ? s.pdfUrl : `${s.pdfUrl.split('#')[0]}#page=${r.page}`;}
function popularNames(r,group){return r.popularTopics.map(key=>popularByKey.get(key)).filter(entry=>entry&&(!group||entry.group===group)).map(entry=>entry.label);}
function searchable(r){return [r.title,r.author,r.source,r.summary,...r.tags,...r.issues,...popularNames(r),categoryFor(r),TYPE_NAMES[r.questionType],r.form,r.language,r.year,EXAM_NAMES[r.exam],questionLabel(r),questions.get(r.id)?.text||''].join(' ');}

function readURL(){
  const p=new URLSearchParams(location.search);
  if(['knowledge','reading','all'].includes(p.get('type'))) state.type=p.get('type');
  if(['4y','2y'].includes(p.get('exam'))) state.exam=p.get('exam');
  if(database.exams.some(e=>String(e.year)===p.get('year'))) state.year=p.get('year');
  state.q=p.get('q') || '';
  if(['oldest','topic','author'].includes(p.get('sort'))) state.sort=p.get('sort');
  const allowedTopics=state.type==='knowledge'?KNOWLEDGE_TOPICS:state.type==='reading'?TOPICS:FILTER_TOPICS;
  state.topics=new Set(p.getAll('topic').filter(t=>allowedTopics.includes(t)));
  state.issues=new Set(p.getAll('issue').filter(t=>ISSUE_NAMES().includes(t)));
  state.popular=new Set(p.getAll('popular').map(key=>key==='life:飲食'?'life:飲食文學':key==='dynasties:戰後臺灣'?'dynasties:近現代':key).filter(key=>popularByKey.has(key)));
  state.tags=new Set(p.getAll('tag').filter(t=>readings.some(r=>r.tags.includes(t))));
  if(['白話','文言','文白對讀'].includes(p.get('language'))) state.language=p.get('language');
  if(readings.some(r=>r.form===p.get('form'))) state.form=p.get('form');
  if(['title','author','summary','tags','text'].includes(p.get('scope'))) state.scope=p.get('scope');
  if(/^\d{1,2}$/.test(p.get('question')||'')) state.question=p.get('question');
  state.saved=p.get('saved')==='1';
  state.view=p.get('view')==='compact'?'compact':'cards';
}

function writeURL(){
  const p=new URLSearchParams();
  for(const key of ['type','exam','year','q','sort','language','form','scope','question']){
    const value=state[key]; const defaultValue={type:'reading',exam:'all',year:'all',q:'',sort:'newest',language:'all',form:'all',scope:'all',question:''}[key];
    if(value!==defaultValue) p.set(key,value);
  }
  for(const topic of state.topics) p.append('topic',topic);
  for(const tag of state.tags) p.append('tag',tag);
  for(const issue of state.issues) p.append('issue',issue);
  for(const key of state.popular) p.append('popular',key);
  if(state.saved) p.set('saved','1');
  if(state.view==='compact') p.set('view','compact');
  const query=p.toString();
  history.replaceState(null,'',location.pathname+(query?'?'+query:'')+location.hash);
}

function filtered(options={}){
  const words=normalized(state.q).split(/\s+/).filter(Boolean);
  const popularSelections=new Map();
  for(const key of state.popular){
    const entry=popularByKey.get(key);
    if(!entry||entry.group===options.ignorePopularGroup)continue;
    if(!popularSelections.has(entry.group))popularSelections.set(entry.group,[]);
    popularSelections.get(entry.group).push(key);
  }
  const result=readings.filter(r=>{
    if(!options.ignoreType && state.type!=='all' && r.questionType!==state.type) return false;
    if(state.exam!=='all' && r.exam!==state.exam) return false;
    if(state.year!=='all' && String(r.year)!==state.year) return false;
    if(state.saved && !saved.has(r.id)) return false;
    if(state.language!=='all' && r.language!==state.language) return false;
    if(state.form!=='all' && r.form!==state.form) return false;
    if(state.question && !(r.start<=Number(state.question) && r.end>=Number(state.question))) return false;
    if(!options.ignoreTopics && state.topics.size && !state.topics.has(categoryFor(r))) return false;
    if(!options.ignoreIssues && state.issues.size && !r.issues.some(issue=>state.issues.has(issue))) return false;
    if(!options.ignoreTags && state.tags.size && ![...state.tags].every(t=>r.tags.includes(t))) return false;
    if([...popularSelections.values()].some(keys=>!keys.some(key=>r.popularTopics.includes(key)))) return false;
    if(words.length){
      let target=r.searchText;
      if(state.scope==='author') target=normalized(r.author+' '+r.source);
      else if(state.scope==='tags') target=normalized([...r.tags,...r.issues,...popularNames(r)].join(' '));
      else if(state.scope==='text') target=normalized(questions.get(r.id)?.text||'');
      else if(state.scope!=='all') target=normalized(r[state.scope]);
      if(!words.every(w=>target.includes(w))) return false;
    }
    return true;
  });
  return result.sort((a,b)=>{
    if(state.sort==='topic') return FILTER_TOPICS.indexOf(categoryFor(a))-FILTER_TOPICS.indexOf(categoryFor(b)) || b.year-a.year || collator.compare(a.exam,b.exam) || a.start-b.start;
    if(state.sort==='author') return (a.author?0:1)-(b.author?0:1) || collator.compare(a.author,b.author) || b.year-a.year || a.start-b.start;
    return (state.sort==='oldest'?a.year-b.year:b.year-a.year) || (a.exam===b.exam?0:a.exam==='4y'?-1:1) || a.start-b.start;
  });
}

function highlight(value){
  const text=String(value??'');
  const words=[...new Set(normalized(state.q).trim().split(/\s+/).filter(Boolean))];
  if(!words.length) return escapeHTML(text);
  let folded='',offset=0;
  const positions=[];
  const units=graphemeSegmenter?graphemeSegmenter.segment(text):Array.from(text,segment=>{const unit={segment,index:offset};offset+=segment.length;return unit;});
  for(const {segment,index} of units){
    const chunk=normalized(segment);
    folded+=chunk;
    for(let i=0;i<chunk.length;i++)positions.push([index,index+segment.length]);
  }
  const ranges=[];
  for(const word of words){
    let start=folded.indexOf(word);
    while(start!==-1){
      ranges.push([positions[start][0],positions[start+word.length-1][1]]);
      start=folded.indexOf(word,start+1);
    }
  }
  ranges.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const merged=[];
  for(const range of ranges){
    const previous=merged[merged.length-1];
    if(previous&&range[0]<=previous[1])previous[1]=Math.max(previous[1],range[1]);
    else merged.push(range.slice());
  }
  let result='',cursor=0;
  for(const [start,end] of merged){result+=escapeHTML(text.slice(cursor,start))+`<mark>${escapeHTML(text.slice(start,end))}</mark>`;cursor=end;}
  return result+escapeHTML(text.slice(cursor));
}

function renderTopics(){
  const base=filtered({ignoreType:true,ignoreTopics:true,ignoreTags:true});
  const counts=new Map(FILTER_TOPICS.map(t=>[t,0]));
  for(const r of base){const c=categoryFor(r);counts.set(c,(counts.get(c)||0)+1);}
  const option=(name,id,kind)=>`<button type="button" class="topic-option" id="topic-${id}" data-topic="${name}" data-question-type="${kind}" aria-pressed="${state.topics.has(name)}"><span class="label">${name}</span><span class="count">${counts.get(name)||0}</span></button>`;
  const byCount=(a,b)=>(counts.get(b.name)||0)-(counts.get(a.name)||0)||a.index-b.index;
  $('reading-subtypes').innerHTML=TOPIC_GROUPS.map((g,gi)=>`<fieldset class="topic-group"><legend>${g.name}</legend>${g.topics.map(([name],index)=>({name,index})).sort(byCount).map(({name,index})=>option(name,'r-'+gi+'-'+index,'reading')).join('')}</fieldset>`).join('');
  $('knowledge-subtypes').innerHTML=KNOWLEDGE_DEFS.map(([name],index)=>({name,index})).sort(byCount).map(({name,index})=>option(name,'k-'+index,'knowledge')).join('');
  $('sidebar-total').textContent=`${currentResults.length} 筆`;
  $('sidebar-note').textContent='先選閱讀理解或語文知識，再依下方小類型篩選；同類型內可複選。';
}
function renderTypes(){
  const base=filtered({ignoreType:true,ignoreTopics:true,ignoreTags:true});
  for(const kind of ['reading','knowledge']) $('type-count-'+kind).textContent=base.filter(r=>r.questionType===kind).length;
  for(const b of document.querySelectorAll('[data-type]')) b.setAttribute('aria-pressed',String(state.type===b.dataset.type));
}

function renderIssues(){
  const base=filtered({ignoreIssues:true});
  $('issue-tags').innerHTML=ISSUE_NAMES().map(name=>({name,count:base.filter(r=>r.issues.includes(name)).length})).sort((a,b)=>b.count-a.count).map(({name,count})=>{
    return `<button type="button" class="keyword issue-keyword" data-issue="${name}" aria-pressed="${state.issues.has(name)}" ${count===0&&!state.issues.has(name)?'disabled':''}>${name}<small>${count}</small></button>`;
  }).join('');
}
function toggleIssue(issue){state.issues.has(issue)?state.issues.delete(issue):state.issues.add(issue);changed();}

function renderPopular(){
  $('popular-groups').innerHTML=(database.popularGroups||[]).map(group=>{
    const counts=new Map();
    for(const r of filtered({ignorePopularGroup:group.key}))for(const key of r.popularTopics)counts.set(key,(counts.get(key)||0)+1);
    const minimum=group.key==='people'||group.key==='books'?2:1;
    const available=group.topics.filter(entry=>(counts.get(entry.key)||0)>=minimum).sort((a,b)=>(counts.get(b.key)||0)-(counts.get(a.key)||0)||b.count-a.count||a.firstYear-b.firstYear||collator.compare(a.label,b.label));
    const button=entry=>`<button class="keyword" type="button" id="popular-${encodeURIComponent(entry.key)}" data-popular="${escapeHTML(entry.key)}" aria-pressed="${state.popular.has(entry.key)}" title="${escapeHTML(entry.note+(group.key==='people'?' 收錄姓名：'+entry.aliases.join('、'):''))}" ${!counts.get(entry.key)&&!state.popular.has(entry.key)?'disabled':''}>${escapeHTML(entry.label)}<small>${counts.get(entry.key)||0}</small></button>`;
    const limit=group.key==='people'||group.key==='books'?10:20;
    const rest=available.slice(limit);
    const extra=rest.length?`<details class="popular-more" data-popular-group="${group.key}" ${expandedPopularGroups.has(group.key)||rest.some(entry=>state.popular.has(entry.key))?'open':''}><summary>更多${group.label}（${rest.length}）</summary><div class="tag-list">${rest.map(button).join('')}</div></details>`:'';
    const scopes=group.key==='dynasties'?`<details class="popular-more popular-scopes" data-popular-group="dynasty-scope" ${expandedPopularGroups.has('dynasty-scope')?'open':''}><summary>查看朝代收錄範圍</summary><dl>${group.topics.map(entry=>`<div><dt>${escapeHTML(entry.label)}</dt><dd>${escapeHTML(entry.note)}<span class="scope-words">收錄字詞：${escapeHTML(entry.aliases.join('、'))}</span></dd></div>`).join('')}</dl></details>`:'';
    return `<div class="popular-group" role="group" aria-labelledby="popular-${group.key}-heading"><h3 id="popular-${group.key}-heading">${escapeHTML(group.label)}</h3><div><div class="tag-list">${available.slice(0,limit).map(button).join('')||'<span class="popular-empty">目前條件沒有對應題目</span>'}</div>${extra}${scopes}</div></div>`;
  }).join('');
}
function togglePopular(key){state.popular.has(key)?state.popular.delete(key):state.popular.add(key);changed();}

function renderActive(){
  const chips=[];
  const add=(key,value,label)=>chips.push(`<button type="button" class="filter-chip" data-remove="${key}" data-value="${escapeHTML(value)}" aria-label="移除${escapeHTML(label)}">${escapeHTML(label)}<span aria-hidden="true">×</span></button>`);
  if(state.exam!=='all') add('exam','',EXAM_NAMES[state.exam]);
  if(state.year!=='all') add('year','',`${state.year} 年`);
  for(const t of state.topics) add('topics',t,t);
  for(const t of state.tags) add('tags',t,'標籤：'+t);
  for(const issue of state.issues) add('issues',issue,issue);
  for(const key of state.popular){const entry=popularByKey.get(key);if(entry)add('popular',key,entry.groupLabel+'：'+entry.label);}
  if(state.q) add('q','',`搜尋：${state.q}`);
  if(state.language!=='all') add('language','',state.language);
  if(state.form!=='all') add('form','',state.form);
  if(state.question) add('question','',`含第 ${state.question} 題`);
  if(state.saved) add('saved','','我的收藏');
  $('active-filters').innerHTML=chips.join('');
}

function questionBlock(r){
  const q=questions.get(r.id);
  if(!q)return '';
  const notes=[];
  if(q.includesAdjacent)notes.push('保留同頁前後文，請依上方題號閱讀。');
  if(q.ocr)notes.push('含掃描辨識或圖表轉錄文字。');
  return `<details class="question-block" open><summary>原題文字 <span>${questionLabel(r)}</span></summary>${notes.length?`<p class="question-note">${notes.join(' ')}</p>`:''}<pre class="question-text" aria-label="${escapeHTML(r.title)}原題文字">${highlight(q.text)}</pre></details>`;
}
function questionText(r){
  const q=questions.get(r.id);
  return `${r.year} 年${EXAM_NAMES[r.exam]}國文 ${questionLabel(r)}\n${r.title}\n題型：${TYPE_NAMES[r.questionType]}｜分類：${categoryFor(r)}\n${r.issues.length?'議題：'+r.issues.join('、')+'\n':''}${pageLabel(r)}\n${q?.includesAdjacent?'（含同頁前後文）\n':''}${q?.ocr?'（含掃描辨識或圖表轉錄文字）\n':''}\n${q?.text||''}`;
}
function solutionBlock(r){
  const items=solutionsByRecord.get(r.id)||[];
  if(!items.length)return '';
  const rows=items.map(item=>{
    const answer=item.answer.includes('ALL')?'本題一律給分':item.answer.map(letter=>`（${letter}）`).join('、');
    return `<section class="solution-item" aria-labelledby="solution-${escapeHTML(item.id)}"><h4 id="solution-${escapeHTML(item.id)}">第 ${item.number} 題<span>答案：${escapeHTML(answer)}</span></h4>${item.caveat?`<p class="solution-caveat">${highlight(item.caveat)}</p>`:''}<p class="solution-analysis">${highlight(item.analysis)}</p><dl class="solution-options">${Object.entries(item.options).map(([letter,text])=>`<div${item.answer.includes(letter)?' class="correct-option"':''}><dt>（${letter}）</dt><dd>${highlight(text)}</dd></div>`).join('')}</dl>${item.references?.length?`<p class="solution-references">補充查證：${item.references.map(ref=>`<a href="${escapeHTML(ref.url)}" target="_blank" rel="noopener">${escapeHTML(ref.title)}</a>`).join('、')}</p>`:''}</section>`;
  }).join('');
  return `<details class="answer-explanation"><summary>查看答案與詳解 <span>${questionLabel(r)}</span></summary><div class="answer-explanation-body">${rows}<p class="solution-note">詳解由本站依考題獨立撰寫，答案已核對測驗中心公告。<a href="${escapeHTML(answerSources.get(`${r.year}-${r.exam}`)||sourceFor(r).answerUrl)}" target="_blank" rel="noopener">官方標準答案</a><button type="button" data-download-solution="${escapeHTML(r.id)}">下載詳解 TXT</button></p></div></details>`;
}
function solutionText(r){
  const items=solutionsByRecord.get(r.id)||[];
  return `${r.year} 年${EXAM_NAMES[r.exam]}國文 ${questionLabel(r)}\n${r.title}\n\n`+items.map(item=>`第 ${item.number} 題｜答案：${item.answer.includes('ALL')?'一律給分':item.answer.join('、')}\n${item.caveat?item.caveat+'\n':''}${item.analysis}\n\n`+Object.entries(item.options).map(([letter,text])=>`（${letter}）${text}`).join('\n')+(item.references?.length?'\n補充查證：\n'+item.references.map(ref=>`${ref.title}：${ref.url}`).join('\n'):'')).join('\n\n')+`\n\n詳解由本站依考題獨立撰寫。\n官方標準答案：${answerSources.get(`${r.year}-${r.exam}`)||sourceFor(r).answerUrl}\n`;
}
function downloadSolution(r){
  const url=URL.createObjectURL(new Blob(['\ufeff'+solutionText(r)],{type:'text/plain;charset=utf-8'})),link=document.createElement('a');
  link.href=url;link.download=`${r.year}年${EXAM_NAMES[r.exam]}國文_第${r.start}${r.end!==r.start?'-'+r.end:''}題_詳解.txt`;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadQuestion(r){
  const blob=new Blob(['\ufeff'+questionText(r)],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`${r.year}年${EXAM_NAMES[r.exam]}國文_第${r.start}${r.end!==r.start?'-'+r.end:''}題.txt`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已下載原題文字檔');
}

function issueExplanation(r){
  const list=r.issues.map(issue=>{
    const official=(database.officialIssueExamples||[]).find(e=>e.id===r.id&&e.issue===issue);
    const reason=r.issueReasons?.[issue]||'依選文與題幹內容整理。';
    return `<div><dt>${escapeHTML(issue)}${official?' <small>官方示例</small>':''}</dt><dd>${highlight(reason)}${official?` <a href="${escapeHTML(official.sourceUrl)}" target="_blank" rel="noopener">查看官方示例</a>`:''}</dd></div>`;
  }).join('');
  return `<details class="issue-explanation"><summary>查看議題收錄說明</summary><div class="issue-explanation-body">${list?`<dl>${list}</dl>`:'<p>本題目前未標註議題。</p>'}<p class="issue-evidence-note">議題對應由本站依選文與題幹內容整理，測驗中心明列的題目另標「官方示例」。<a href="${escapeHTML(database.curriculumIssues.sourceUrl)}" target="_blank" rel="noopener">課綱議題依據</a></p></div></details>`;
}

function readingCard(r){
  const isSaved=saved.has(r.id);
  const byline=[r.author,r.source].filter(Boolean).join('｜');
  return `<article class="reading" id="${escapeHTML(r.id)}"><header class="reading-head"><div class="reading-meta"><span class="exam-badge ${r.exam==='2y'?'two':''}">${EXAM_NAMES[r.exam]}</span><span>${r.year} 年</span><span>${questionLabel(r)}</span></div><div class="card-classification"><span class="question-kind ${r.questionType}">${TYPE_NAMES[r.questionType]}</span><span class="topic-pill">${escapeHTML(categoryFor(r))}</span></div></header><h3>${highlight(r.title)}</h3>${byline?`<p class="byline">${highlight(byline)}</p>`:''}<p class="reading-summary">${highlight(r.summary)}</p>${questionBlock(r)}${solutionBlock(r)}<div class="reading-tags">${r.issues.map(t=>`<button class="issue-card-tag" type="button" data-issue="${escapeHTML(t)}" title="${r.officialIssues.includes(t)?'測驗中心官方示例':'本站依內容整理'}">${escapeHTML(t)}${r.officialIssues.includes(t)?' <small>官方示例</small>':''}</button>`).join('')}${r.tags.map(t=>`<button type="button" data-tag="${escapeHTML(t)}">#${escapeHTML(t)}</button>`).join('')}</div>${issueExplanation(r)}<footer class="reading-foot"><div class="text-meta"><span>${escapeHTML(r.form)}</span><span>${escapeHTML(r.language)}</span><span>${pageLabel(r)}</span></div><div class="card-actions"><button type="button" class="source-link" data-copy-question="${escapeHTML(r.id)}">複製題目</button><button type="button" data-download-question="${escapeHTML(r.id)}">下載 TXT</button><button type="button" class="save-button" data-save="${escapeHTML(r.id)}" aria-pressed="${isSaved}" aria-label="${isSaved?'取消收藏':'收藏'}${escapeHTML(r.title)}"><span aria-hidden="true">${isSaved?'♥':'♡'}</span>${isSaved?'已收藏':'收藏'}</button><button type="button" data-copy="${escapeHTML(r.id)}" aria-label="複製${escapeHTML(r.title)}的引用資料">複製引用</button></div></footer></article>`;
}

function render(scroll=false){
  if(!database) return;
  const focusId=document.activeElement?.id;
  currentResults=filtered();
  const pageSize=state.view==='compact'?30:18;
  const pages=Math.max(1,Math.ceil(currentResults.length/pageSize));
  page=Math.min(Math.max(page,1),pages);
  const start=(page-1)*pageSize;
  renderTypes();renderTopics();renderIssues();renderPopular();renderActive();
  $('results-heading').textContent=state.type==='all'?'題目索引':TYPE_NAMES[state.type];
  $('results').classList.toggle('compact',state.view==='compact');
  if(currentResults.length){
    $('results').innerHTML=currentResults.slice(start,start+pageSize).map(readingCard).join('');
    $('results-status').textContent=`第 ${start+1}–${Math.min(start+pageSize,currentResults.length)} 筆，共 ${currentResults.length} 筆`;
  } else {
    const savedEmpty=state.saved && !saved.size;
    $('results-status').textContent='共 0 筆';
    $('results').innerHTML=`<div class="empty-state"><h3>${savedEmpty?'還沒有收藏的題目':'找不到符合條件的題目'}</h3><p>${savedEmpty?'在題目下方點選「收藏」，即可將篇目留在這個瀏覽器。':'試試較短的關鍵字，或清除部分條件後再查詢。'}</p><button type="button" data-clear>查看全部題目</button></div>`;
  }
  $('pagination').hidden=currentResults.length<=pageSize;
  $('previous').disabled=page===1; $('next').disabled=page>=pages;
  $('page-select').innerHTML=Array.from({length:pages},(_,i)=>`<option value="${i+1}" ${page===i+1?'selected':''}>${i+1}</option>`).join('');
  $('page-total').textContent=`／共 ${pages} 頁`;
  $('saved-count').textContent=readings.filter(r=>saved.has(r.id)).length;
  $('saved-filter').setAttribute('aria-pressed',String(state.saved));
  for(const b of document.querySelectorAll('[data-exam]')) b.setAttribute('aria-pressed',String(state.exam===b.dataset.exam));
  for(const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',String(state.view===b.dataset.view));
  for(const key of ['year','sort','language','form','question']) $(key).value=state[key];
  $('search-scope').value=state.scope;
  if($('search').value!==state.q) $('search').value=state.q;
  $('export-csv').disabled=!currentResults.length;
  $('export-txt').disabled=!currentResults.length;
  writeURL();
  if(focusId?.startsWith('topic-')||focusId?.startsWith('popular-')) $(focusId)?.focus({preventScroll:true});
  if(scroll) $('results-heading').scrollIntoView({behavior:'instant',block:'start'});
}

function changed(){page=1;render();}
function reset(){Object.assign(state,{type:'reading',exam:'all',year:'all',q:'',sort:'newest',language:'all',form:'all',scope:'all',question:'',saved:false});state.topics.clear();state.tags.clear();state.issues.clear();state.popular.clear();changed();}
function toggleTag(tag){state.tags.has(tag)?state.tags.delete(tag):state.tags.add(tag);changed();}
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3000);}
function dialog(title,body){$('dialog-title').textContent=title;$('dialog-body').innerHTML=body;$('info-dialog').showModal();$('dialog-close').focus();}
async function copyText(text,message){
  try{await navigator.clipboard.writeText(text);toast(message);}catch{dialog('複製資料','<p>請選取下方文字並複製。</p><textarea class="copy-box" readonly aria-label="待複製的內容">'+escapeHTML(text)+'</textarea>');$('dialog-body').querySelector('textarea').select();}
}
function citation(r){return `${r.year} 年${EXAM_NAMES[r.exam]}國文，${questionLabel(r)}：${r.author? r.author+' ':''}${r.title}。${pageLabel(r)}。\n${pdfLink(r)}`;}

function showPopularGuide(){dialog('熱門主題收錄方式',`<dl><dt>議題</dt><dd>議題名稱依課綱，介面目前提供16項，本站依選文與題幹的實質內容整理對應；測驗中心明列的題目另標「官方示例」。<a href="https://www.tcte.edu.tw/index.php?mod=TVETest/issue19" target="_blank" rel="noopener">課綱議題依據</a></dd><dt>新奇、生活</dt><dd>依選文內容整理。新奇包含鬼怪、動物、神話傳說、奇人奇事與笑話；生活包含飲食文學、讀書學習、職涯工作、人際溝通、商業消費與生活技藝。沒有明確相關內容者不強行歸類。</dd><dt>朝代、人名、書名</dt><dd>依作者出處及原題（含題幹、選項）實際出現的名稱建立索引，不由作者年代推定文本朝代。人名合併可確認的別名，書名合併同書的篇章名稱；兩者都只收錄全站出現至少兩筆的項目，清單也僅顯示目前查詢條件下達兩筆的項目。朝代的收錄字詞可在該列展開查看。</dd><dt>筆數與篩選</dt><dd>單題或共用選文的題組各計一筆，同一筆重複提及同名不重複計數。同類可複選，符合其中一項即可；不同類與其他查詢條件交叉篩選。各類主題依目前條件的出現次數由多至少排列。每列筆數計算時保留其他條件，不限制該列已選的詞，因此可以繼續加入同類詞。「更多人名／書名」可展開完整清單；選取條件會保存在查詢連結。</dd></dl>`);}

function showHelp(){dialog('使用說明',`<dl><dt>先選題型，再選考試與年度</dt><dd>側欄先分為「閱讀理解題」「語文知識題」，再選下方的小類型，再搭配四技二專或二技、年度與關鍵字查詢。切換題型時重設主題與標籤，保留考試別、年度及搜尋詞。</dd><dt>兩類題目如何區分</dt><dd>語文知識以字音字形、字詞成語、語法修辭、篇章組織、應用文格式及國學文學等知識運用為主；閱讀理解以依據提供的文本、圖表或情境進行理解、推論、比較與統整為主。短文中的詞語選填也可能歸為語文知識。題組保留完整選文，依主要測驗能力歸類。</dd><dt>主題與考點</dt><dd>閱讀理解保留 10 項主題；語文知識依 10 項考點查找。分類可複選。「熱門主題」分議題、新奇、生活、朝代、人名、書名六類。各類可複選，不同類交叉篩選；朝代、人名與書名依原題實際字詞整理，詳見「查看收錄方式」。多個搜尋詞以空格分開，會同時比對；進階搜尋可指定語體、形式、搜尋欄位與題號。</dd><dt>直接閱讀與下載原題</dt><dd>每筆直接顯示原題文字，包含題幹、選項及對應的閱讀材料，可選取、複製或下載 TXT。「下載題目 TXT」匯出目前全部查詢結果，包含其他分頁；「收錄與來源」另提供兩類整批文字檔與各年度整卷文字。辨識文字會標示。</dd><dt>逐題答案與詳解</dt><dd>點開每筆原題下方的「查看答案與詳解」，可逐題閱讀正答依據與四個選項的辨析。詳解由本站依原題獨立撰寫，並核對官方答案；複數答案、全數給分及舊題疑義隨題說明。單筆可下載詳解 TXT，上方「下載詳解 TXT」則匯出目前全部查詢結果的題目與詳解，包含其他分頁。</dd><dt>收藏與分享</dt><dd>收藏保存在這個瀏覽器；「匯出索引」下載查詢結果的 CSV，「複製查詢連結」會包含題型及其他條件。</dd><dt>題數與筆數</dt><dd>單題各列一筆，共用選文的題組合併一筆，索引筆數與原卷題數不同。收錄選擇題，不含作文題。</dd></dl>`);}
function showTopicGuide(){dialog('題型與小類型',`<p>先分閱讀理解與語文知識，再依小類型查找。題型與主題對應由本站依題目內容整理。</p><h3>閱讀理解</h3><div class="topic-guide">${TOPIC_GROUPS.flatMap(g=>g.topics.map(([name,note])=>`<div><h3>${name}</h3><p>${note}</p></div>`)).join('')}</div><h3>語文知識</h3><div class="topic-guide">${KNOWLEDGE_DEFS.map(([name,note])=>`<div><h3>${name}</h3><p>${note}</p></div>`).join('')}</div>`);}
function showSources(){
  const officialList=(database.officialIssueExamples||[]).map(e=>`<li><a href="${escapeHTML(e.sourceUrl)}" target="_blank" rel="noopener">${escapeHTML(e.issue)}：${escapeHTML(e.id.split('-')[0]+' 年'+EXAM_NAMES[e.id.split('-')[1]]+'第 '+e.questionNumbers.join('、')+' 題')}</a></li>`).join('');
  const issueEvidence=`<p>議題名稱依課綱；題目對應由本站依選文與題幹內容整理。以下另有測驗中心明列的官方示例：</p><ul>${officialList}</ul>`;
  const years=[...new Set(database.exams.map(e=>e.year))].sort((a,b)=>b-a);
  const cell=(year,exam)=>{const s=exams.get(`${year}-${exam}`);return s?`<a href="exam-texts/${s.id}.txt" download>文字 TXT</a><a href="${escapeHTML(s.pdfUrl)}" target="_blank" rel="noopener">官方試卷${s.pdfUrl.endsWith('.zip')?' ZIP':' PDF'}</a>${s.answerUrl?`<a href="${escapeHTML(s.answerUrl)}" target="_blank" rel="noopener">答案</a>`:`<a href="${escapeHTML(s.archiveUrl)}" target="_blank" rel="noopener">公告頁</a>`}`:'—';};
  dialog('收錄範圍與官方來源',`<p>收錄民國 ${Math.min(...years)} 至 ${Math.max(...years)} 年四技二專、二技國文科選擇題，分為語文知識題與閱讀理解題。全站 ${readings.length} 筆索引，涵蓋 ${database.statistics.physicalQuestions} 題選擇題，對應 ${database.exams.length} 份試卷。</p>${issueEvidence}<p>標題可為索引擬題；作者、作品名稱與題號依官方原卷標示，未註明出處者不另推定。摘要由索引撰寫，原題文字可直接在網站閱讀；各年度整份文字檔與官方答案見下表。</p><p class="download-types"><a href="技職國文語文知識題90-115.txt" download>下載語文知識題 TXT</a>　<a href="技職國文閱讀理解題90-115.txt" download>下載閱讀理解題 TXT</a></p><p><a href="https://www.tcte.edu.tw/index.php?mod=TVETest/down_exam4y" target="_blank" rel="noopener">四技二專歷屆試題入口</a>　<a href="https://www.tcte.edu.tw/index.php?mod=TVETest/down_exam2y" target="_blank" rel="noopener">二技歷屆試題入口</a></p><div class="source-table-wrap"><table class="source-table"><caption>PDF 頁碼從檔案封面起算。92 年四技二專原卷為 ZIP 格式。</caption><thead><tr><th scope="col">年度</th><th scope="col">四技二專</th><th scope="col">二技</th></tr></thead><tbody>${years.map(y=>`<tr><th scope="row">${y} 年</th><td>${cell(y,'4y')}</td><td>${cell(y,'2y')}</td></tr>`).join('')}</tbody></table></div>`);
}

function exportCSV(){
  const cell=value=>{let s=String(value??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const rows=[['題型','考點／主題','課綱議題','新奇','生活','朝代','人名','書名','考試別','年度','起始題號','結束題號','選文標題','作者','出處','內容摘要','主分類','標籤','文本形式','語體','PDF起始頁','PDF結束頁','官方試卷','官方答案'],...currentResults.map(r=>[TYPE_NAMES[r.questionType],categoryFor(r),r.issues.join('、'),...['novelty','life','dynasties','people','books'].map(group=>popularNames(r,group).join('、')),EXAM_NAMES[r.exam],r.year,r.start,r.end,r.title,r.author,r.source,r.summary,r.category,r.tags.join('、'),r.form,r.language,r.page,r.pageEnd,pdfLink(r),sourceFor(r).answerUrl||''])];
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob), link=document.createElement('a');link.href=url;link.download='技職國文選文索引.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已匯出 ${currentResults.length} 筆索引`);
}

function exportQuestions(){
  const heading=`技職國文原題｜${TYPE_NAMES[state.type]}\n共 ${currentResults.length} 筆；依目前查詢條件與排序匯出。\n選文標題可為索引擬題，題目依原卷轉錄。題幹與選文已整理為連續段落。\n`;
  const content=heading+'\n'+currentResults.map(questionText).join('\n\n'+'＝'.repeat(28)+'\n\n');
  const blob=new Blob(['\ufeff'+content],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`技職國文原題_${TYPE_NAMES[state.type]}_${currentResults.length}筆.txt`;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已下載 ${currentResults.length} 筆原題文字`);
}

function exportSolutions(){
  const count=currentResults.reduce((sum,r)=>sum+(solutionsByRecord.get(r.id)?.length||0),0);
  const heading=`技職國文題目與詳解｜${TYPE_NAMES[state.type]}\n共 ${currentResults.length} 筆、${count} 題；依目前查詢條件與排序匯出。\n詳解由本站依原題獨立撰寫，答案核對測驗中心公告；疑義與查證資料隨題保留。\n`;
  const content=heading+'\n'+currentResults.map(r=>questionText(r)+'\n\n【答案與詳解】\n'+solutionText(r)).join('\n\n'+'＝'.repeat(28)+'\n\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/plain;charset=utf-8'})),link=document.createElement('a');
  link.href=url;link.download=`技職國文題目與詳解_${TYPE_NAMES[state.type]}_${count}題.txt`;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已下載 ${count} 題與詳解`);
}

function bindEvents(){
  $('search-form').addEventListener('submit',e=>{e.preventDefault();clearTimeout(searchTimer);state.q=$('search').value.trim();changed();});
  $('search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.q=$('search').value.trim();changed();},180);});
  for(const key of ['year','sort','language','form','question']) $(key).addEventListener('change',()=>{state[key]=$(key).value;changed();});
  $('search-scope').addEventListener('change',()=>{state.scope=$('search-scope').value;changed();});
  $('topics').addEventListener('click',e=>{const b=e.target.closest('[data-topic]');if(!b)return;const topic=b.dataset.topic,kind=b.dataset.questionType;const selected=state.topics.has(topic);if(state.type!==kind){state.type=kind;state.topics.clear();state.tags.clear();}selected?state.topics.delete(topic):state.topics.add(topic);changed();});
  document.querySelectorAll('[data-exam]').forEach(b=>b.addEventListener('click',()=>{state.exam=b.dataset.exam;changed();}));
  document.querySelectorAll('[data-type]').forEach(b=>b.addEventListener('click',()=>{state.type=b.dataset.type;state.topics.clear();state.tags.clear();changed();}));
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.view;changed();}));
  $('saved-filter').addEventListener('click',()=>{state.saved=!state.saved;changed();});
  $('issue-tags').addEventListener('click',e=>{const b=e.target.closest('[data-issue]');if(b)toggleIssue(b.dataset.issue);});
  $('popular-groups').addEventListener('click',e=>{const b=e.target.closest('[data-popular]');if(b)togglePopular(b.dataset.popular);});
  $('popular-groups').addEventListener('toggle',e=>{const group=e.target.dataset.popularGroup;if(group)e.target.open?expandedPopularGroups.add(group):expandedPopularGroups.delete(group);},true);
  $('popular-guide-open').addEventListener('click',showPopularGuide);
  $('results').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-clear'))return reset();
    if(b.hasAttribute('data-copy-question')){const r=readings.find(r=>r.id===b.dataset.copyQuestion);if(r)copyText(questionText(r),'已複製原題文字');return;}
    if(b.hasAttribute('data-download-solution')){const r=readings.find(r=>r.id===b.dataset.downloadSolution);if(r)downloadSolution(r);return;}
    if(b.hasAttribute('data-download-question')){const r=readings.find(r=>r.id===b.dataset.downloadQuestion);if(r)downloadQuestion(r);return;}
    if(b.hasAttribute('data-issue'))return toggleIssue(b.dataset.issue);
    if(b.hasAttribute('data-tag'))return toggleTag(b.dataset.tag);
    if(b.hasAttribute('data-save')){const id=b.dataset.save;saved.has(id)?saved.delete(id):saved.add(id);try{localStorage.setItem(STORE_KEY,JSON.stringify([...saved]));}catch{toast('這個瀏覽器無法保存收藏，目前仍可使用收藏清單。');}render();if(!state.saved)$('results').querySelector(`[data-save="${CSS.escape(id)}"]`)?.focus({preventScroll:true});}
    if(b.hasAttribute('data-copy')){const r=readings.find(r=>r.id===b.dataset.copy);if(r)copyText(citation(r),'已複製選文引用資料');}
  });
  $('active-filters').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b)return;const k=b.dataset.remove;if(['topics','tags','issues','popular'].includes(k))state[k].delete(b.dataset.value);else if(k==='saved')state.saved=false;else state[k]=['q','question'].includes(k)?'':'all';changed();});
  $('clear-filters').addEventListener('click',reset);
  $('share-filter').addEventListener('click',()=>copyText(location.href,'已複製目前的查詢連結'));
  $('export-csv').addEventListener('click',exportCSV);
  $('export-txt').addEventListener('click',exportQuestions);
  $('export-solutions').addEventListener('click',exportSolutions);
  $('previous').addEventListener('click',()=>{page--;render(true);});$('next').addEventListener('click',()=>{page++;render(true);});
  $('page-select').addEventListener('change',()=>{page=Number($('page-select').value);render(true);});
  $('help-open').addEventListener('click',showHelp);
  for(const id of ['sources-open','archives-open']) $(id).addEventListener('click',showSources);
  $('topic-guide-open').addEventListener('click',showTopicGuide);
  $('dialog-close').addEventListener('click',()=>$('info-dialog').close());
  $('info-dialog').addEventListener('click',e=>{if(e.target===$('info-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
  window.addEventListener('popstate',()=>{Object.assign(state,{type:'reading',exam:'all',year:'all',q:'',sort:'newest',topics:new Set(),tags:new Set(),issues:new Set(),popular:new Set(),language:'all',form:'all',scope:'all',question:'',saved:false,view:'cards'});readURL();changed();});
}

async function loadData(){
  try{
    const [response,questionResponse,solutionResponse]=await Promise.all([fetch('assets/index-data.9d28aedaca2f.json'),fetch('questions.json'),fetch('explanations.json')]);
    if(!response.ok||!questionResponse.ok||!solutionResponse.ok)throw new Error('Cannot load index');database=await response.json();
    questions=new Map((await questionResponse.json()).map(q=>[q.id,q]));
    const solutions=await solutionResponse.json();
    solutionsByRecord=new Map(Object.entries(solutions.byRecord));
    answerSources=new Map(solutions.exams.map(e=>[e.id,e.sourceUrl]));
    exams=new Map(database.exams.map(e=>[e.id,e]));
    popularByKey=new Map((database.popularGroups||[]).flatMap(group=>group.topics.map(entry=>[entry.key,{...entry,group:group.key,groupLabel:group.label}])));
    readings=database.readings.map(r=>({...r,author:r.author||'',source:r.source||'',pageEnd:r.pageEnd||r.page,tags:r.tags||[],issues:(r.issues||[]).filter(issue=>ISSUE_NAMES().includes(issue)),popularTopics:r.popularTopics||[],officialIssues:(database.officialIssueExamples||[]).filter(e=>e.id===r.id).map(e=>e.issue)}));
    for(const r of readings)r.searchText=normalized(searchable(r));
    const years=[...new Set(database.exams.map(e=>e.year))].sort((a,b)=>b-a);
    $('year').innerHTML='<option value="all">所有年度</option>'+years.map(y=>`<option value="${y}">${y} 年</option>`).join('');
    const forms=[...new Set(readings.map(r=>r.form))].sort(collator.compare);
    $('form').innerHTML='<option value="all">所有形式</option>'+forms.map(f=>`<option value="${escapeHTML(f)}">${escapeHTML(f)}</option>`).join('');
    readURL();
    if(matchMedia('(max-width:760px)').matches)document.querySelector('.topic-disclosure').open=false;
    bindEvents();render();
  }catch(error){console.error(error);$('results-status').textContent='題目資料暫時無法載入';$('results').innerHTML='<div class="empty-state"><h3>請重新載入索引</h3><p>你也可以先從下方官方歷屆試題入口閱讀原卷。</p><button type="button" id="retry-load">重新載入</button><p><a href="https://www.tcte.edu.tw/index.php?mod=TVETest/down_exam4y" target="_blank" rel="noopener">四技二專官方試題</a>　<a href="https://www.tcte.edu.tw/index.php?mod=TVETest/down_exam2y" target="_blank" rel="noopener">二技官方試題</a></p></div>';$('retry-load').addEventListener('click',()=>location.reload());}
}
async function loadVisitorCount(){
  const output=$('visitor-count');
  if(!output)return;
  let visitorId;
  try{visitorId=localStorage.getItem('tvet-visitor-id-v1');}catch{}
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId||'')){
    visitorId=crypto.randomUUID();
    try{localStorage.setItem('tvet-visitor-id-v1',visitorId);}catch{}
  }
  const display=async response=>{
    if(!response.ok)throw new Error('Visitor count unavailable');
    const result=await response.json();
    if(!Number.isSafeInteger(result.total)||result.total<0)throw new Error('Invalid visitor count');
    output.textContent=result.total.toLocaleString('zh-TW');
    $('visitor-unit').hidden=false;
  };
  try{
    await display(await fetch('/api/visitors',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visitorId}),cache:'no-store',signal:AbortSignal.timeout(8000)}));
  }catch{
    try{await display(await fetch('/api/visitors',{cache:'no-store',signal:AbortSignal.timeout(8000)}));}
    catch{output.textContent='暫時無法讀取';}
  }
}
loadData();
loadVisitorCount();
