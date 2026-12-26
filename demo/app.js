'use strict';

const content = JSON.parse(document.querySelector('#word-data').textContent);
const assets = JSON.parse(document.querySelector('#site-assets').textContent);
const speechPack = JSON.parse(document.querySelector('#speech-pack').textContent);
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const entries = new Map(content.entries.map(entry => [entry.id, entry]));
const availableLevels = new Set(content.entries.map(entry => entry.source.main_grade));
const levelNames = ['一级','二级','三级','四级','五级','六级','七至九级'];
const examples = new Map();
const patterns = new Map();
const practicePatterns = new Map([...availableLevels].map(level => [level, new Map()]));
for (const entry of entries.values()) {
  for (const sense of entry.senses) {
    examples.set(sense.example.id, {example:sense.example, entry});
    for (const pattern of sense.patterns) {
      patterns.set(pattern.id, {pattern, entry});
      practicePatterns.get(entry.source.main_grade).set(pattern.zh, pattern);
      examples.set(pattern.example.id, {example:pattern.example, entry});
    }
  }
}

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const HUNGER_AFTER = 10 * 60 * 60 * 1000;
const MAX_ENERGY = 50;
const START_ENERGY = 6;
const STORAGE = 'hsk-verb-partner-demo-v1';
const COLLEGE_HOME = 'https://gjzw.bnu.edu.cn/';
const COLLEGE_NAME = '北京师范大学国际中文教育学院';
const defaults = () => ({energy:START_ENERGY, snacks:0, tick:Date.now(), born:Date.now(), signins:{}, events:[], learned:{}, reviewed:{}, studyDays:{}, favoriteWords:{}, favoriteExamples:{}, pinyin:true, english:true, gamePinyin:false, gameEnglish:false});
let saved = defaults();
try { saved = {...saved, ...JSON.parse(localStorage.getItem(STORAGE) || '{}')}; } catch { /* file storage can be unavailable */ }
let activeLevel = availableLevels.has(saved.level) ? saved.level : 1;
const levelName = (level, english) => english ? (level === 7 ? 'Levels 7–9' : `Level ${level}`) : levelNames[level - 1];
const levelTitle = (level = activeLevel) => `HSK ${levelName(level, true)}`;
const levelEntries = () => content.entries.filter(entry => entry.source.main_grade === activeLevel);
const isCurrentLevel = id => entries.get(id)?.source.main_grade === activeLevel;
let page = {name:'cover'};
let historyStack = [];
let lesson;
let game;
let modeSidebarOpen = true;
let checkinOpen = false;
let audioTimer;
let activeClip;
let toastTimer;
let displayedPetState;

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safe = escapeHTML;
const studyHighlight = text => `<span class="study-target">${safe(text)}</span>`;

function highlightRanges(text, ranges) {
  let end = 0;
  let html = '';
  for (const [start, stop] of ranges) {
    html += safe(text.slice(end,start)) + studyHighlight(text.slice(start,stop));
    end = stop;
  }
  return html + safe(text.slice(end));
}

function pinyinSound(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g,'')
    .normalize('NFC').replaceAll('ü','v');
}

const hanLength = text => [...text.matchAll(/\p{Script=Han}/gu)].length;
const pinyinSyllables = new Set(`
  a ai an ang ao e ê ei en eng er o ou m n ng hm hng r
  ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu
  pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu
  ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu
  fa fan fang fei fen feng fo fou fu
  da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo
  ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo
  na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo nv nve
  la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun luo lv lve
  ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo
  ka kai kan kang kao ke ken keng kong kou ku kua kuai kuan kuang kui kun kuo
  ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo
  ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun
  qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun
  xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun
  zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo
  cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo
  sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo
  ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo
  za zai zan zang zao ze zei zen zeng zi zong zou zu zuan zui zun zuo
  ca cai can cang cao ce cen ceng ci cong cou cu cuan cui cun cuo
  sa sai san sang sao se sen seng si song sou su suan sui sun suo
  ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun
  wa wai wan wang wei wen weng wo wu
`.trim().split(/\s+/));

// Pinyin is often printed without spaces inside words. Align syllables to Han
// characters when an exact spelling could also refer to a different word.
function pinyinAlignment(letters, expected) {
  const endings = letters.map((_, start) => {
    const candidates = [];
    let sound = '', tones = 0;
    for (let index = start; index < letters.length && index < start + 6; index++) {
      if (index > start && letters[index].start !== letters[index-1].end) break;
      tones += letters[index].tones;
      if (tones > 1) break;
      sound += letters[index].sound;
      if (pinyinSyllables.has(sound)) candidates.push(index+1);
    }
    return candidates.reverse();
  });
  const deadEnds = new Set();
  function align(start, remaining) {
    if (start === letters.length || remaining === 0) return start === letters.length && remaining === 0 ? [] : null;
    const key = start * (expected+1) + remaining;
    if (deadEnds.has(key)) return null;
    for (const end of endings[start]) {
      const rest = align(end,remaining-1);
      if (rest) return [start,...rest];
    }
    deadEnds.add(key);
    return null;
  }
  const aligned = align(0,expected);
  return aligned && [...aligned,letters.length];
}

function studyText(text, entry) {
  const optional = entry.display_word.match(/^(\p{Script=Han}+)（(\p{Script=Han}+)）$/u);
  const word = optional ? `${optional[1]}(?:${optional[2]})?` : entry.display_word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const matches = [...text.zh.matchAll(new RegExp(word,'gu'))];
  const chinese = highlightRanges(text.zh,matches.map(match=>[match.index,match.index+match[0].length]));
  if (!saved.pinyin || !text.pinyin || !matches.length) return {chinese, pinyin:safe(text.pinyin)};

  const letters = Array.from(text.pinyin.matchAll(/\p{Script=Latin}\p{M}*/gu), match => ({
    start:match.index,end:match.index+match[0].length,sound:pinyinSound(match[0]),
    tones:(match[0].normalize('NFD').match(/[\u0300\u0301\u0304\u030c]/g) || []).length,
  }));
  const normalized = letters.map(letter=>letter.sound).join('');
  const reading = pinyinSound((entry.teaching_pinyin ?? entry.source.pinyin)).replace(/[()（）\s'’·-]/g,'');
  const candidates = [];
  if (reading && !optional) {
    for (let start = normalized.indexOf(reading); start !== -1; start = normalized.indexOf(reading,start+1)) {
      candidates.push([start,start+reading.length]);
    }
  }
  const aligned = candidates.length === matches.length ? null : pinyinAlignment(letters,hanLength(text.zh));
  const ranges = aligned ? matches.map(match=>{
    const start = hanLength(text.zh.slice(0,match.index));
    return [aligned[start],aligned[start+hanLength(match[0])]];
  }) : candidates.length === matches.length ? candidates : [];
  const pinyin = highlightRanges(text.pinyin,ranges.map(([start,end])=>[letters[start].start,letters[end-1].end]));
  return {chinese,pinyin};
}

const pad = number => String(number).padStart(2, '0');
function dateKey(time = Date.now()) {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
}
const todayName = () => new Intl.DateTimeFormat('zh-CN', {month:'long',day:'numeric',weekday:'long'}).format(new Date());
const timeLabel = time => new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}).format(time);

function persist() {
  try { localStorage.setItem(STORAGE, JSON.stringify(saved)); } catch { /* continue in this tab */ }
}
function recordStudy(time = Date.now()) {
  const key = dateKey(time);
  saved.studyDays[key] = Math.max(saved.studyDays[key] ?? 0,time);
}
function lastStudyBefore(time) {
  const recorded = [...Object.values(saved.studyDays), ...Object.values(saved.learned),
    ...Object.values(saved.reviewed).map(item=>item.last),
    ...saved.events.filter(event=>/^(学习|复习)「/.test(event.label)).map(event=>event.time)];
  return recorded.reduce((latest,item)=>item <= time && item > latest ? item : latest,saved.born);
}
function energyEvent(delta, label, time = Date.now()) {
  const before = saved.energy;
  saved.energy = Math.max(0, Math.min(MAX_ENERGY, before + delta));
  saved.events.push({time, label, delta:saved.energy - before, energy:saved.energy});
}
function settle(time = Date.now()) {
  const steps = Math.floor((time - saved.tick) / FOUR_HOURS);
  if (steps <= 0) return false;
  for (let i = 1, limit = Math.min(steps,saved.energy); i <= limit; i++) {
    energyEvent(-1, '经过 4 小时', saved.tick + i * FOUR_HOURS);
  }
  saved.tick += steps * FOUR_HOURS;
  persist();
  return true;
}
function toast(message) {
  clearTimeout(toastTimer);
  notice.textContent = message;
  notice.classList.add('active');
  toastTimer = setTimeout(() => notice.classList.remove('active'), 2400);
}
function go(name, options = {}) {
  historyStack.push(page);
  page = {name, ...options};
  render(true);
}
function back() {
  page = historyStack.pop() ?? {name:'home'};
  const resume = page.cardReturn;
  delete page.cardReturn;
  render(true);
  if (resume) {
    const copy = app.querySelector('.face-back .flash-copy');
    if (!copy) return;
    copy.scrollTop = resume.scrollTop;
    copy.querySelector(`button[data-action="detail"][data-id="${CSS.escape(resume.id)}"]`)?.focus({preventScroll:true});
  }
}
function home() {
  page = {name:'home'};
  historyStack = [{name:'cover'}];
  render(true);
}

function modeOf(screen = page) {
  if (screen.name === 'lesson') return screen.lesson.mode;
  if (screen.name === 'practice' || screen.name === 'game') return 'practice';
  return screen.activity;
}

function isRecordsScreen() {
  return page.name === 'records' || page.name === 'record' || page.fromRecords;
}

function button(text, action, options = {}) {
  const {className = 'button', id, pressed, disabled, label, describedBy} = options;
  return `<button type="button" class="${className}" data-action="${safe(action)}"${id === undefined ? '' : ` data-id="${safe(id)}"`}${pressed === undefined ? '' : ` aria-pressed="${Boolean(pressed)}"`}${disabled ? ' disabled' : ''}${label ? ` aria-label="${safe(label)}"` : ''}${describedBy ? ` aria-describedby="${safe(describedBy)}"` : ''}>${text}</button>`;
}
const outline = (text, action, id) => button(text, action, {className:'button outline', id});
const primary = (text, action, disabled = false) => button(text, action, {className:'button primary', disabled});
const speakButton = (text, label = '播放发音') => button('◖))', 'speak', {className:'icon-button', id:text, label});
const brand = () => button('<span class="mark muduo-mark" aria-hidden="true"><i class="muduo-handle"></i><i class="muduo-body"></i><i class="muduo-rim"></i><i class="muduo-clapper"></i></span><span class="brand-name">verbnet</span>', 'cover', {className:'brand',label:reviewInterface()?'verbnet cover':'verbnet 封面'});
const pinyinLine = (text, html = safe(text)) => saved.pinyin && text ? `<p class="pinyin" lang="zh-Latn">${html}</p>` : '';
const wordPinyin = entry => pinyinLine((entry.teaching_pinyin ?? entry.source.pinyin),studyHighlight((entry.teaching_pinyin ?? entry.source.pinyin)));
const englishLine = text => saved.english ? `<p lang="en">${safe(text)}</p>` : '';
const bilingualLines = (text, pinyin) => `${pinyinLine(text.pinyin,pinyin)}${englishLine(text.en)}`;
const hintButton = (field, label) => button(field==='pinyin'?'Pīn':'EN',field,{className:'button soft',pressed:saved[field],label});
const hintButtons = () => `<div class="row options study-hints" lang="en" aria-label="Language hints">${hintButton('pinyin','pinyin')}${hintButton('english','English')}</div>`;
const backButton = () => button(pearlIcon(9),'back',{className:'glass-btn back',label:'返回'});
function heading(title, message = '') {
  return `<div class="section-head">${backButton()}<div class="screen-title"><h1>${safe(title)}</h1>${message ? `<p>${safe(message)}</p>` : ''}</div></div>`;
}
const studyHeading = heading;
function petStatus(energy = saved.energy, time = Date.now(), activity = lastStudyBefore(time)) {
  const hungry = time - activity >= HUNGER_AFTER;
  if (energy === 0) return {pose:'empty', title:'完全没力气', line:'我一点力气也没有了……陪我学一个词，好吗？'};
  if (energy >= MAX_ENERGY) return {pose:'full', title:hungry ? '精神力满格 · 饿了' : '精神力满格', line:hungry ? '我有力气站起来啦，不过肚子饿了。陪我练一个词吧！' : '谢谢你陪我学习！我现在有力气站起来啦！'};
  if (hungry) return {pose:'hungry', title:'肚子饿了', line:'我饿啦！我们已经 10 个小时没一起学习了，陪我练一个词吧。'};
  if (energy >= 8) return {pose:'bright', title:'精神很好', line:'谢谢你一直陪我！我还想和你多学一个词。'};
  if (energy >= 3) return {pose:'calm', title:'状态不错', line:'你好呀！今天想学哪个动词？我陪你一起。'};
  return {pose:'sleepy', title:'有点累', line:'我有点累，先趴一会儿。你复习一个词，我就会好一点。'};
}
function meter(value) {
  const segments = 10;
  const filled = Math.floor(value * segments / MAX_ENERGY);
  return `<div class="meter" role="meter" aria-label="小狗精神力" aria-valuemin="0" aria-valuemax="${MAX_ENERGY}" aria-valuenow="${value}" aria-valuetext="${value} 分，满分 ${MAX_ENERGY} 分">${Array.from({length:segments},(_,i)=>`<i class="${i<filled?'on':''}" aria-hidden="true"></i>`).join('')}<span aria-hidden="true">${value}/${MAX_ENERGY}</span></div>`;
}
function puppy(state, speaks = false) {
  const {pose,title} = state;
  const portrait = pose === 'full' ? (assets.puppyStanding ?? assets.puppy) : ['sleepy','empty'].includes(pose) ? (assets.puppyRest ?? assets.puppy) : assets.puppy;
  const sprite = portrait ? `<img class="pup pup-sprite" src="${portrait}" alt="" draggable="false">` : '<span class="pup"><i class="pup-tail"></i><i class="pup-body"></i><i class="pup-paw left"></i><i class="pup-paw right"></i><span class="pup-head"><i class="pup-ear left"></i><i class="pup-ear right"></i><i class="pup-tuft"></i><i class="pup-eye left"></i><i class="pup-eye right"></i><i class="pup-muzzle"></i><i class="pup-nose"></i><i class="pup-mouth"></i></span><i class="pup-collar"></i></span>';
  const reactions = ['Smile','Side','Roll'].map(name =>
    `<img class="pup-reaction pup-${name.toLowerCase()}" src="${assets[`puppy${name}`]}" alt="" draggable="false">`
  ).join('');
  const body = `<span class="puppy-spark a" aria-hidden="true">✦</span><span class="puppy-spark b" aria-hidden="true">✧</span>${pose==='hungry'?'<span class="puppy-tummy" aria-hidden="true">咕噜…</span>':''}<span class="puppy-rest" aria-hidden="true">z<span>z</span></span><span class="puppy-shadow" aria-hidden="true"></span>${sprite}${reactions}<span class="hero-caption" aria-hidden="true">拖动旋转 · 双击复位</span>`;
  const label = `虚拟小狗，${title}。向任意方向拖动或按方向键旋转，单击微笑，双击回到正面，连续点击四次打滚。`;
  return button(body,'pet-pat',{className:`puppy-stage ${pose}`,id:speaks?'speaks':'cover',
    label,describedBy:speaks?'pet-dialogue':undefined});
}
function collegeLink() {
  const logo = assets.collegeLogo ?? `${COLLEGE_HOME}Content/web/images/logo.png`;
  return `<a class="college-mark" href="${COLLEGE_HOME}" target="_blank" rel="noopener noreferrer" aria-label="访问${COLLEGE_NAME}官网（新标签页）"><img src="${logo}" alt="${COLLEGE_NAME}" width="360" height="60"></a>`;
}
function collegeFooter() {
  return `<footer class="college-footer"><div class="wrap college-footer-inner">${collegeLink()}<span>© 2026</span></div></footer>`;
}
const openBookIcon = '<span class="book-icon"></span>';
function switchMode(mode) {
  if (modeOf() === mode && (page.name==='practice'||(page.name==='lesson' && lesson.index<lesson.ids.length))) return;
  const recent = historyStack.findLast(screen =>
    ['lesson','practice','game'].includes(screen.name) && modeOf(screen) === mode);
  if (recent?.lesson && recent.lesson.index < recent.lesson.ids.length) go('lesson',{lesson:recent.lesson});
  else if (recent?.game && !recent.game.done) go('game',{game:recent.game});
  else if (mode === 'practice') go('practice');
  else beginLesson(mode);
}

function openPersonalPage(name, fromSidebar = false) {
  if (page.name === name || !['records','checkins'].includes(name)) return;
  const personalSidebar = fromSidebar || page.personalSidebar;
  if (name === 'records') {
    go('records',{personalSidebar});
  } else {
    const current = new Date();
    go('checkins',{year:current.getFullYear(),month:current.getMonth(),selected:dateKey(current),personalSidebar});
  }
}

function miniFeature(title, symbol, description, action, variant = '', className = 'feature') {
  return button(`<span class="glyph ${variant}" aria-hidden="true">${symbol}</span><span><strong>${title}</strong><p>${description}</p></span>`, action, {className});
}
function coverView() {
  return `<header class="wrap top cover-top"><button class="cover-logo" data-action="cover">词语搭档<small>VERBNET</small></button><nav class="cover-nav" aria-label="网站介绍"><a href="#cover-modes">学习模式</a><a href="#cover-pet">养宠规则</a></nav>${primary('进入学习','home')}</header>
    <main class="wrap" id="main" tabindex="-1"><div class="cover-hero"><section class="cover-copy">
    <p class="section-label">HSK 一级至六级</p>
    <h1>从一个动词，<br>学会一句话。</h1>
    <p class="intro-example">从「吃」到「吃苹果」，再试着说一句<br><span>「我每天早上都吃一个苹果。」</span></p>
    <div class="cover-actions">${primary('开始学习','home')}<a href="#cover-modes">了解学习模式 ↓</a></div>
    <div class="intro-numbers"><span><b>${content.entries.length.toLocaleString('en-US')}</b> 个词条</span><span><b>${content.statistics.patterns.toLocaleString('en-US')}</b> 条用法</span></div></section>
    <div class="hero-stage">${puppy(petStatus(10,0,0))}
    <div class="hero-card"><div class="hero-card-head"><strong class="study-target">吃</strong><p><span class="study-target">chī</span><br>to eat</p></div><div class="hero-chips"><span>吃饭</span><span>吃苹果</span><span>吃面包</span></div></div></div></div>
    <section class="cover-section" id="cover-modes">
      <div class="cover-section-head"><h2>三种学习模式</h2></div>
      <div class="features cover-modes">
        ${miniFeature('学习词卡',pearlIcon(1),'听发音，读例句。翻过词卡，看看这个动词还能和哪些词搭配。','cover-learn')}
        ${miniFeature('自选练习',pearlIcon(2),'听音、看图、配对、排句子，从八种题型中选一种练一练。','cover-game')}
        ${miniFeature('复习词网',pearlIcon(3),'先回想一个搭配，再翻面核对。也可以只复习收藏的词。','cover-review')}
      </div>
    </section>
    <section class="cover-section cover-pet" id="cover-pet">
      <div class="cover-pet-intro"><span class="treat-biscuit" aria-hidden="true"></span><h2>养宠规则</h2><p>每天学几个词，给小狗添点精神力。</p></div>
      <div class="care-list">
        <details><summary>签到和学习 <span>每次 +1 点</span></summary><p>每天首次签到、学完一个新词或复习一个词，小狗都会增加 1 点精神力。同一个词每天只计一次复习奖励。</p></details>
        <details><summary>精神力变化 <span>每 4 小时 −1 点</span></summary><p>离线也会计时。如果连续 10 小时没有学完新词、复习词语或完成一轮练习，小狗就会饿。</p><p>精神力降到 0 点时，小狗会没力气。达到 ${MAX_ENERGY} 点时，它就会站起来。你可以在「我的签到」查看变化。</p></details>
        <details><summary>零食奖励 <span>全对得 1 份</span></summary><p>一轮练习中每道题第一次都答对，就能获得 1 份零食。回到学习首页，点「喂小狗」就能用 1 份零食增加 1 点精神力。满值时也可以喂。</p></details>
      </div>
    </section>
    <section class="cover-section cover-progress"><div><h2>随时回来复习</h2><p>在「我的学习」查看学习记录、单词本和收藏句库。<br>学习进度、收藏和小狗状态都保存在当前浏览器里。</p></div>${primary('进入学习首页','home')}</section></main>
    ${collegeFooter()}`;
}

const pearlPaths=['M3 10L12 3L21 10V21H15V14H9V21H3Z','M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21','M4 16L17 3L21 7L8 20L3 21Z M14 6L18 10','M3 11A9 9 0 1 1 5 18M3 4V11H10M12 7V12L16 14','M4 20V13M11 20V4M18 20V9','M3 6H21V21H3ZM7 3V9M17 3V9M8 15L11 18L16 12','M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z','M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 5Q25 12 19 19','M4 12H20M13 5L20 12L13 19','M20 12H4M11 5L4 12L11 19','M4 12L10 18L20 6','M3 4H21V20H3ZM9 4V20','M6 10L12 16L18 10']
const pearlIcon = n => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${pearlPaths[n]}"/></svg>`;
const pearlButton = (text,action,id,className='glass-btn',label,disabled=false) =>
  button(text,action,{className,id,label,disabled});

function pearlLayout(view, cardOpen) {
  const names=['首页','学习','练习','复习','我的学习','我的签到'];
  const keys=['home','learn','practice','review','records','checkins'];
  const current=isRecordsScreen()?'records':modeOf()||page.name;
  const links=keys.map((key,n)=>{
    const action=n===0?'home':n<4?'switch-mode':'sidebar-personal';
    return `<button class="rail-link" data-action="${action}" data-id="${key}" aria-label="${names[n]}" ${current===key?'aria-current="page"':''}>${pearlIcon(n)}<span>${names[n]}</span></button>`;
  }).join('');
  const count=Object.keys(saved.signins).length;
  const rail=`<aside class="rail"><div class="rail-title">${pearlButton('词语搭档<small>VERBNET</small>','cover',null,'rail-brand')}
    <button class="rail-toggle" data-action="rail" aria-expanded="${modeSidebarOpen}" aria-label="切换侧栏">${pearlIcon(11)}</button></div>
    <nav>${links}</nav>${pearlButton(`<img alt="" src="${assets.puppyStanding||assets.puppy}">已签到 ${count} 天`,'checkins',null,'rail-dog')}</aside>`;
  const number=n=>String(n).padStart(2,'0');
  const caption=cardOpen?`${lesson.preview?'预览':current==='review'?'复习词卡':'今日词卡'}　${number(lesson.index+1)} / ${number(lesson.ids.length)}`:todayName();
  const level=pearlButton('HSK '+levelName(activeLevel,false)+pearlIcon(12),'level');
  const extra=current==='home'?pearlButton(pearlIcon(5)+(saved.signins[dateKey()]?'今日已签到':'签到'),saved.signins[dateKey()]?'checkins':'sign'):
    page.name==='records'?pearlButton(pearlIcon(6)+'单词本','record','favorites'):'';
  const header=cardOpen||['home','records'].includes(page.name)?
    `<header class="pearl-head"><div><h1>${current==='home'?'欢迎回来':names[keys.indexOf(current)]}</h1><p>${caption}</p></div><div>${level}${extra}</div></header>`:
    `<div class="other-head">${level}</div>`;
  return `<div class="pearl-shell ${modeSidebarOpen?'':'folded'}">${rail}<main id="main" tabindex="-1" class="pearl-main view-${page.name}">${header}${view}</main></div>`;
}

function deckButtons(){
  const {ids,index}=lesson;
  const start=Math.max(0,Math.min(index-2,ids.length-5));
  const dots=ids.slice(start,start+5).map((_,i)=>pearlButton('', 'browse',i+start,
    'pearl-dot'+(i+start===index?' active':''),'第 '+(i+start+1)+' 张')).join('');
  const done=lesson.done?.includes(index);
  return `<div class="pearl-dots">${dots}</div><div class="pearl-actions">
    ${pearlButton(pearlIcon(9),'browse',index-1,'glass-btn','上一张',index===0)}
    ${pearlButton(pearlIcon(10)+'已掌握','complete',undefined,'glass-btn mastered','已掌握',done)}
    ${pearlButton(pearlIcon(8),'browse',index+1,'glass-btn','下一张',index===ids.length-1)}
    ${lesson.mode==='review'&&!done?pearlButton('再练一次','again',undefined,'retry'):''}</div>`;
}
function deckLayers(){
  const edge=(step,label)=>{
    const index=lesson.index+step;
    if(index<0||index>=lesson.ids.length)return '';
    return pearlButton('', 'browse',index,'deck-edge '+(step<0?'left':'right'),label);
  };
  return `<div class="deck-layer far"></div><div class="deck-layer near"></div>${edge(-1,'切换到前一张词卡')}${edge(1,'切换到后一张词卡')}`;
}

function slideCards(previous, direction, bounds, scroll){
  const deck=app.querySelector('.flashcard');
  const stage=deck.querySelector('.flash-stage');
  const box=deck.getBoundingClientRect();
  // Keep the old face out of the active stage so rapid navigation never queues a stale render.
  previous.inert=true;
  previous.setAttribute('aria-hidden','true');
  previous.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  previous.classList.add('departing');
  previous.style.width=bounds.width+'px';
  previous.style.height=bounds.height+'px';
  previous.style.left=(bounds.left-box.left)+'px';
  previous.style.top=(bounds.top-box.top)+'px';
  deck.append(previous);
  previous.querySelector('.flash-copy').scrollTop=scroll;
  const timing={duration:410,easing:'cubic-bezier(.25,.65,.32,1)'};
  const distance=Math.min(box.width*.55,window.innerWidth*.36)*direction;
  const motion=previous.animate([
    {transform:'none',opacity:1,zIndex:3},
    {transform:`translateX(${-distance}px) rotate(${-direction*5}deg) scale(.89)`,opacity:.96,zIndex:3,offset:.46},
    {transform:`translateX(${-distance*.92}px) scale(.86)`,opacity:.72,zIndex:0,offset:.55},
    {transform:`translateX(${-distance*.20}px) scale(.83)`,opacity:0,zIndex:0}
  ],timing);
  motion.onfinish=motion.oncancel=()=>previous.remove();
  // Animate position independently of the stage's rotateY flip.
  stage.animate([
    {translate:`${distance*.55}px 0`,scale:'.86',opacity:.25},
    {translate:`${distance*.35}px 0`,scale:'.94',opacity:1,offset:.48},
    {translate:'0px 0',scale:'1',opacity:1}
  ],timing);
  for(const layer of deck.querySelectorAll('.deck-layer')){
    const shift=distance*(layer.classList.contains('far')?.07:.14);
    layer.animate([{translate:`${shift}px 0`},{translate:`${-shift}px 0`},{translate:'0px 0'}],timing);
  }
}

function browseCard(index){
  if(index<0||index>=lesson.ids.length||index===lesson.index)return;
  const previous=app.querySelector('.flash-stage .flash-face:not([inert])');
  const direction=Math.sign(index-lesson.index);
  const animate=previous?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bounds=animate && previous.closest('.flashcard').getBoundingClientRect();
  const scroll=animate && previous.querySelector('.flash-copy').scrollTop;
  lesson.index=index;
  lesson.flipped=lesson.expanded=lesson.revealed=false;
  render(true);
  if(animate)slideCards(previous,direction,bounds,scroll);
}

function pearlHome(){
  const state=petStatus();
  const modes=['学习','练习','复习'].map((name,n)=>pearlButton(
    `<span>${pearlIcon(n+1)}<i>${pearlIcon(8)}</i></span><strong>${name}</strong><small>${['认识新词和常用搭配','用例句练习词语搭配','巩固学过的词语'][n]}</small>`,
    ['start-learn','practice-menu','start-review'][n],undefined,'pearl-mode')).join('');
  return `<section class="pearl-hero">${puppy(state,true)}
    <div id="pet-dialogue">${safe(state.line)}</div><small>拖动旋转　·　轻点摸摸我　·　双击复位</small>
    <div class="hero-options">${pearlButton('精神力 '+saved.energy,'checkins')}${saved.snacks?pearlButton('喂小狗 × '+saved.snacks,'feed'):''}</div></section>
    <div class="pearl-modes">${modes}</div><footer class="pearl-credit">${collegeLink()}${pearlButton('邀请朋友','invite',undefined,'invite-link')}</footer>`;
}

function pearlRecords(){
  const ids=Object.keys(saved.learned).filter(id=>entries.has(id)).sort((a,b)=>saved.learned[b]-saved.learned[a]);
  const days=Array.from({length:7},(_,i)=>{
    const day=new Date();day.setDate(day.getDate()+i-6);
    return {label:i===6?'今天':(day.getMonth()+1)+'/'+day.getDate(),count:ids.filter(id=>dateKey(saved.learned[id])===dateKey(day)).length};
  });
  const max=Math.max(1,...days.map(d=>d.count));
  const bars=days.map(d=>`<div>${d.count}<i style="height:${d.count/max*72}%"></i><small>${d.label}</small></div>`).join('');
  const stats=['累计学习','今日新学','累计签到'].map((title,n)=>pearlButton(
    `${title}<span><em>${[ids.length,days[6].count,Object.keys(saved.signins).length][n]}</em> ${n===2?'天':'词'}</span>`,
    n===2?'checkins':'record',['all','today'][n],'pearl-stat')).join('');
  const tab=page.tab||0;
  const tabs=['词语','搭配','例句'].map((name,n)=>pearlButton(name,'recent',n,'glass-btn'+(tab===n?' mastered':''))).join('');
  const rows=ids.slice(0,tab===2?3:9).map(id=>{
    const entry=entries.get(id),sense=entry.senses[0],pattern=sense.patterns[0];
    const item=tab===2?sense.example:tab===1?pattern:null;
    const parts=item&&studyText(item,entry);
    const text=item?pinyinLine(item.pinyin,parts.pinyin)+parts.chinese:wordPinyin(entry)+studyHighlight(entry.display_word);
    return pearlButton(text,tab===1&&pattern?'detail':'word',tab===1&&pattern?pattern.id:id,'recent-word');
  }).join('');
  return `<div class="pearl-stats">${stats}</div><div class="pearl-lower"><section><h2>近七天学习</h2><small>每日新学词数</small><div class="pearl-chart">${bars}</div></section>
    <section><h2>最近学习</h2><nav>${tabs}</nav><div class="recent-grid tab-${tab}">${rows||pearlButton('开始学习','start-learn')}</div></section></div>
    <div class="record-links">${pearlButton('单词本','record','favorites')}${pearlButton('收藏句库','record','sentences')}</div>`;
}

const coreEntryIds = new Set(content.entries.filter(entry => entry.senses.some(
  sense => sense.patterns.some(pattern => pattern.teaching_layer === '核心候选')
)).map(entry => entry.id));
function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}
function dueEntries() {
  const now = Date.now();
  return Object.keys(saved.learned).filter(id => isCurrentLevel(id) && (!saved.reviewed[id] || saved.reviewed[id].due <= now));
}
function beginLesson(mode, supplied = null, preview = false) {
  let ids = supplied;
  if (!ids && mode === 'learn') {
    const currentEntries = levelEntries();
    const coreEntries = currentEntries.filter(entry => coreEntryIds.has(entry.id));
    const extraEntries = currentEntries.filter(entry => !coreEntryIds.has(entry.id));
    const unseen = coreEntries.filter(entry => !saved.learned[entry.id]);
    const extra = extraEntries.filter(entry => !saved.learned[entry.id]);
    ids = (unseen.length || extra.length ? [...shuffled(unseen),...shuffled(extra)] : shuffled(coreEntries)).slice(0,6).map(entry => entry.id);
  }
  if (!ids && mode === 'review') {
    const due = shuffled(dueEntries());
    const already = Object.keys(saved.learned).filter(id => isCurrentLevel(id) && !due.includes(id));
    ids = [...due,...shuffled(already)].slice(0,6);
  }
  lesson = {mode, ids, index:0, flipped:false, revealed:false, expanded:false, finished:0, earned:0, preview};
  go('lesson',{lesson});
}
function phraseGrade(pattern, level) {
  const matched = pattern.matched_partner_grades ?? pattern.partners.map(hit => hit.source_matches[0]?.main_grade);
  const grades = [...new Set(matched.filter(grade => typeof grade === 'string' || grade > level))];
  return grades.length ? `Includes HSK ${grades.join(', ')} vocabulary` : 'Extension';
}
function collocationContent(pattern, level) {
  const {chinese,pinyin} = studyText(pattern,patterns.get(pattern.id).entry);
  const tag = level && pattern.teaching_layer === '拓展' ? `<span class="tag extra">${safe(phraseGrade(pattern, level))}</span>` : '';
  const note = pattern.usage_note_zh ? `<span class="quiet" lang="zh-CN">${safe(pattern.usage_note_zh)}</span>` : '';
  return `<span class="collocation-chinese" lang="zh-CN">${chinese}</span>${saved.pinyin?`<span class="collocation-pinyin" lang="zh-Latn">${pinyin}</span>`:''}${saved.english?`<span class="collocation-english" lang="en">${safe(pattern.en)}</span>`:''}${note}${tag}`;
}
function collocationCard(pattern, level, className = 'collocation-card') {
  return button(collocationContent(pattern, level), 'detail', {className, id:pattern.id});
}
function wordNetwork(entry, omit = new Set()) {
  return entry.senses.map(sense => {
    const shown = sense.patterns.filter(pattern => !omit.has(pattern.id));
    if (!shown.length) return '';
    return `<section class="meaning"><p class="group-head" lang="zh-CN">${safe(sense.meaning_zh)}</p>${englishLine(sense.gloss_en)}<div class="collocation-grid">${shown.map(pattern=>collocationCard(pattern, entry.source.main_grade)).join('')}</div></section>`;
  }).join('');
}
function favoriteWord(entry) {
  const active = Boolean(saved.favoriteWords[entry.id]);
  return button(active ? '★' : '☆','favorite-word',{className:'icon-button star', id:entry.id, pressed:active, label:active ? 'Remove saved word' : 'Save word'});
}
function wordToolbar(entry, {sense, extension = false} = {}) {
  const meaning = sense ? (saved.english
    ? `<p class="word-definition" lang="en">${safe(sense.gloss_en)}</p>`
    : `<p class="word-definition" lang="zh-CN">${safe(sense.meaning_zh)}</p>`) : '';
  return `<div class="word-toolbar">
    <div class="word-heading"><h2 class="mode-headword" lang="zh-CN">${studyHighlight(entry.display_word)}</h2>${wordPinyin(entry)}${meaning}</div>
    ${extension ? '<span class="tag extra">Extension</span>' : ''}
  </div>`;
}
function exampleContent(example, entry) {
  const {chinese,pinyin} = studyText(example,entry);
  return `<div class="example-line"><strong lang="zh-CN">${chinese}</strong>${speakButton(example.zh,'Play example sentence')}</div>${bilingualLines(example,pinyin)}`;
}
function cardSummary(entry, expanded) {
  const core = coreEntryIds.has(entry.id);
  const ranked = entry.senses.flatMap(sense => sense.patterns.map(pattern=>({sense,pattern})))
    .sort((left,right)=>Number(right.pattern.teaching_layer === '核心候选') - Number(left.pattern.teaching_layer === '核心候选'));
  const preview = entry.preview_pattern_ids
    ? entry.preview_pattern_ids.map(id => ranked.find(row => row.pattern.id === id))
    : ranked.filter(row => !core || row.pattern.teaching_layer === '核心候选').slice(0,3);
  const lead = preview[0]?.sense ?? entry.senses[0];
  const example = lead.example;
  const list = `<div class="collocation-grid">${preview.map(({pattern})=>collocationCard(pattern)).join('')}</div>`;
  const omit = new Set(preview.map(({pattern})=>pattern.id));
  const more = ranked.length>preview.length ? `<div class="card-more">${button(expanded?'Hide additional collocations':'Show more collocations','expand',{className:'button soft',pressed:expanded})}${expanded?wordNetwork(entry,omit):''}</div>` : '';
  return `${wordToolbar(entry, {sense: lead, extension: !core})}
    <div class="learn-card-body"><div class="learn-collocations"><p class="group-head">Common collocations</p>${list}</div>
    <div class="card-example"><p class="group-head">Example sentence</p>${exampleContent(example,entry)}</div></div>${more}`;
}
function reviewNetwork(entry) {
  const branches = entry.senses.map(sense=>{
    const pairs = sense.patterns.map(pattern=>{
      const {example} = pattern;
      return `<li class="review-pair">
        ${collocationCard(pattern, entry.source.main_grade, 'collocation-card review-phrase')}
        <div class="review-example">${exampleContent(example,entry)}</div>
      </li>`;
    }).join('');
    return `<section class="review-branch" aria-labelledby="${safe(sense.id)}-review"><h3 id="${safe(sense.id)}-review" lang="zh-CN">${safe(sense.meaning_zh)}</h3>${englishLine(sense.gloss_en)}
      <ul class="review-pairs" aria-label="Collocations and matching sentences">${pairs}</ul></section>`;
  }).join('');
  return `<div class="review-network">${wordToolbar(entry)}<div class="review-branches" aria-label="All collocations and examples">${branches}</div></div>`;
}
function cardTools(entry, phrase) {
  const hint = (field, text, label) => button(text, field, {
    className:'card-switch', pressed:saved[field], label
  });
  const speaker = '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 5Q25 12 19 19"/></svg>';
  return `<div class="card-tools">
    <div role="group" aria-label="Language hints">${hint('pinyin','Pīn','Pīn · 拼音 · Pinyin')}${hint('english','EN','EN · 英文 · English')}</div>
    <div>${button(speaker,'speak',{className:'icon-button',id:phrase||entry.id,label:'Play pronunciation'})}${phrase?'':favoriteWord(entry)}</div>
  </div>`;
}

function cardFront(entry, review) {
  const sense = entry.senses[0];
  const word = `${wordPinyin(entry)}<h2 class="mode-headword" lang="zh-CN">${studyHighlight(entry.display_word)}</h2>`;
  if (review) return `<span class="card-face-label">试着回想一个搭配</span>${word}${englishLine(sense.gloss_en)}`;
  const example = sense.example;
  const {chinese,pinyin} = studyText(example,entry);
  return `${word}<div class="front-definition" lang="zh-CN">${safe(sense.meaning_zh)}</div>${englishLine(sense.gloss_en.replace(/; /g," · "))}
    <div class="front-sentence">${pinyinLine(example.pinyin,pinyin)}<div lang="zh-CN">${chinese}</div>${englishLine(example.en)}</div>`;
}

function lessonView() {
  const review = lesson.mode === 'review';
  if (!lesson.ids.length) return `<div lang="en">${studyHeading('复习','学完一个词后，就可以在这里复习它的搭配。')}<section class="sheet"><h2>试一张复习词卡</h2><p>先回想一个搭配，再翻面核对。</p><div class="row actions">${primary('开始学习','start-learn')}${outline('预览复习卡','preview-review')}</div></section></div>`;
  if (lesson.index >= lesson.ids.length) return `<div lang="en">${studyHeading(review ? '复习完成' : '学习完成')}<section class="sheet"><h2>${lesson.preview?'预览完成':`本轮完成 ${lesson.finished} 个词`}</h2><p>${lesson.preview?'开始学习后就能记录进度。':`小狗精神力 +${lesson.earned}`}</p><div class="row actions">${primary('回到首页','home')}${outline('再来一轮',review?'start-review':'start-learn')}</div></section></div>`;
  const entry = entries.get(lesson.ids[lesson.index]);
  const face = (side, body, label) => {
    const active = lesson.flipped === (side === 'back');
    const hint = side === 'front' && !review ? '<span class="flip-hint" aria-hidden="true">↻ Tap to flip</span>' : '';
    const copy = side === 'back' ? `<div class="card-flow">${body}</div>` : body;
    return `<section class="flash-face face-${side}"${active ? '' : ' inert aria-hidden="true"'}>${button(hint,'flip',{className:'flip-zone',label})}${cardTools(entry)}<div class="flash-copy">${copy}</div></section>`;
  };
  const front = cardFront(entry, review);
  const reverse = review ? reviewNetwork(entry) : cardSummary(entry,lesson.expanded);
  return `<div class="lesson-frame">
    <div class="flashcard${review?' review-flashcard':''}">${deckLayers()}<div class="flash-stage${lesson.flipped?' turned':''}">${face('front',front,'Flip to the back')}${face('back',reverse,'Flip to the front')}</div></div>
    ${deckButtons()}</div>`;
}

function flipCard() {
  lesson.flipped = !lesson.flipped;
  lesson.revealed ||= lesson.flipped;
  const stage = app.querySelector('.flash-stage');
  stage.classList.toggle('turned',lesson.flipped);
  for (const side of ['front','back']) {
    const face = stage.querySelector(`.face-${side}`);
    const visible = lesson.flipped === (side === 'back');
    face.inert = !visible;
    if (visible) face.removeAttribute('aria-hidden');
    else face.setAttribute('aria-hidden','true');
  }
  stage.querySelector(`.face-${lesson.flipped?'back':'front'} .flip-zone`).focus({preventScroll:true});

}

function exampleCard(example, entry) {
  const active = Boolean(saved.favoriteExamples[example.id]);
  return `<section class="sheet example-panel" lang="en"><div class="row spread"><h2>例句</h2>${button(active ? '★ 已收藏' : '☆ 收藏例句','favorite-example',{className:'button soft', id:example.id, pressed:active})}</div>${exampleContent(example,entry)}</section>`;
}
function detailView() {
  const {pattern, entry} = patterns.get(page.id);
  const level = entry.source.main_grade;
  const {chinese,pinyin} = studyText(pattern,entry);
  const note = pattern.usage_note_zh ? `<p class="quiet" lang="zh-CN">${safe(pattern.usage_note_zh)}</p>` : '';
  return `<div lang="en">${studyHeading('搭配详情','Collocation')}<section class="sheet">${cardTools(entry,pattern.spoken_zh ?? pattern.zh)}<span class="tag">${pattern.teaching_layer === '拓展' ? safe(phraseGrade(pattern,level)) : levelTitle(level)}</span><h2 class="detail-word mode-headword" lang="zh-CN">${chinese}</h2>${bilingualLines(pattern,pinyin)}${note}</section>${exampleCard(pattern.example,entry)}</div>`;
}
function wordView() {
  const entry = entries.get(page.id);
  return `<div>${studyHeading('词语网络','Word network')}<section class="sheet word-card">${cardTools(entry)}${wordPinyin(entry)}<h2 lang="zh-CN">${studyHighlight(entry.display_word)}</h2></section><section class="sheet">${wordNetwork(entry)}</section>${entry.senses.map(sense=>exampleCard(sense.example,entry)).join('')}</div>`;
}

function finishWord(remembered) {
  lesson.done ||= [];
  if (lesson.done.includes(lesson.index)) return;
  const id = lesson.ids[lesson.index];
  const entry = entries.get(id);
  const now = Date.now();
  if (!lesson.preview) {
    settle(now);
    recordStudy(now);
    let rewarded = false;
    if (lesson.mode === 'learn' && !saved.learned[id]) {
      saved.learned[id] = now;
      rewarded = true;
    } else if (lesson.mode === 'review') {
      const old = saved.reviewed[id];
      saved.reviewed[id] = {last:now, due:now + (remembered ? 24 : 0.5)*60*60*1000, days:[...new Set([...(old?.days || []),dateKey(now)])]};
      rewarded = !old?.days?.includes(dateKey(now));
    }
    if (rewarded) {
      const before = saved.energy;
      energyEvent(1, `${lesson.mode === 'learn' ? '学习' : '复习'}「${entry.display_word}」`, now);
      lesson.earned += saved.energy - before;
      toast(saved.energy === before ? 'Progress saved · Puppy is at full energy' : 'Puppy energy +1');
    }
    persist();
  }
  lesson.done.push(lesson.index);
  lesson.finished++;
  const next = lesson.ids.findIndex((_, i) => i > lesson.index && !lesson.done.includes(i));
  const pending = next < 0 ? lesson.ids.findIndex((_, i) => !lesson.done.includes(i)) : next;
  if (pending >= 0) return browseCard(pending);
  lesson.index = lesson.ids.length;
  render(true);
}

const historyLists = {
  today:['今日已学','今天学到的新动词'], all:['全部已学','你学过的全部动词'],
  favorites:['单词本','你收藏的动词'], sentences:['句库','你收藏的句子'],
};
const learnedToday = () => Object.keys(saved.learned).filter(id=>dateKey(saved.learned[id]) === dateKey());
const reviewedToday = () => Object.values(saved.reviewed).filter(record=>record.days?.includes(dateKey())).length;
function listRow(name, count, id) {
  return button(`<strong>${name}</strong><span class="quiet">${count} ›</span>`,'record',{className:'list-row',id});
}
function libraryView() {
  const group = (label, words) => `<section class="sheet"><h2>${label}</h2><div class="word-index">${words.map(entry=>button(safe(entry.display_word),'word',{className:'button soft',id:entry.id})).join('')}</div></section>`;
  const currentEntries = levelEntries();
  const label = levelName(activeLevel, false);
  return `${heading(`${label}动词词网`,`${currentEntries.length} 个词条 · 点一个动词展开已收录的用法`)}
    ${group(`${label}学习内容`,currentEntries.filter(entry => coreEntryIds.has(entry.id)))}
    ${group('拓展词条',currentEntries.filter(entry => !coreEntryIds.has(entry.id)))}`;
}
function recordView() {
  const type = page.id;
  const [title,intro] = historyLists[type];
  if (type === 'sentences') {
    const cards = Object.keys(saved.favoriteExamples).filter(id=>examples.has(id)).map(id=>{
      const {example,entry} = examples.get(id);
      return exampleCard(example,entry);
    }).join('');
    return `${heading(title,intro)}${cards ? `${hintButtons()}${cards}` : '<section class="sheet"><h2>这里还没有句子</h2><p>打开搭配详情，点击「收藏例句」。</p></section>'}`;
  }
  const ids = (type === 'today' ? learnedToday() : Object.keys(type === 'all' ? saved.learned : saved.favoriteWords)).filter(id=>entries.has(id));
  ids.reverse();
  return `${heading(title,type === 'today' ? `${ids.length} 个新词 · 已复习 ${reviewedToday()} 词` : intro)}
    ${type === 'favorites' && ids.length ? button('复习这些收藏词','review-favorites',{className:'button primary'}) : ''}
    <section class="sheet stack history-words">${ids.length ? ids.map(id => {
      const entry = entries.get(id);
      const pronunciation = saved.pinyin ? `<span lang="zh-Latn">${studyHighlight((entry.teaching_pinyin ?? entry.source.pinyin))}</span> ` : '';
      return button(`<strong lang="zh-CN">${studyHighlight(entry.display_word)}</strong><span class="quiet">${pronunciation}</span>`,'word',{id,className:'list-row'});
    }).join('') : '<p>这里还没有词。学完一张词卡，或点星号收藏一个词。</p>'}</section>`;
}

function calendarView() {
  const today = dateKey();
  const {year, month, selected} = page;
  const first = new Date(year,month,1);
  const offset = (first.getDay()+6)%7;
  const days = new Date(year,month+1,0).getDate();
  const whichDay = new Date(`${selected}T00:00:00`);
  const end = new Date(whichDay.getFullYear(),whichDay.getMonth(),whichDay.getDate()+1).getTime();
  const events = saved.events.filter(event=>event.time>=whichDay.getTime() && event.time<end);
  const prior = saved.events.findLast(event=>event.time<whichDay.getTime());
  const start = prior?.energy ?? START_ENERGY;
  const latest = events.at(-1)?.energy ?? start;
  const hasRecord = end > saved.born && selected <= today;
  const state = petStatus(latest,Math.min(end-1,Date.now()));
  return `${heading('我的签到','回看签到日历和小狗的精神力。')}
    <div class="calendar-layout"><section class="sheet"><div class="row spread">${button('‹','month-prev',{className:'icon-button',label:'上个月'})}<h2>${year} 年 ${month+1} 月</h2>${button('›','month-next',{className:'icon-button',label:'下个月'})}</div><div class="calendar">${'一二三四五六日'.split('').map(day=>`<span class="weekday">${day}</span>`).join('')}${'<span></span>'.repeat(offset)}${Array.from({length:days},(_,index)=>{
      const key = `${year}-${pad(month+1)}-${pad(index+1)}`;
      return `<button type="button" class="day" data-action="pick-day" data-id="${key}" data-signed="${Boolean(saved.signins[key])}" aria-pressed="${selected === key}" aria-label="${key}${saved.signins[key]?'，已签到':''}">${index+1}</button>`;
    }).join('')}</div></section>
    <section class="sheet"><div class="row spread"><h2>${selected === today ? '今天的小狗状态' : `${selected} 的小狗状态`}</h2> ${selected===today&&!saved.signins[selected]?primary('今日签到','sign'):`<span class="tag">${saved.signins[selected]?'已签到':'未签到'}</span>`}</div>
    ${hasRecord ? `<p>${state.title} · 精神力 ${latest}/${MAX_ENERGY}</p><canvas class="chart" aria-label="精神力从 ${start} 点变化到 ${latest} 点，满分 ${MAX_ENERGY} 点" role="img"></canvas>${events.length ? events.map(event=>`<div class="event"><span>${timeLabel(event.time)} · ${safe(event.label)}</span><strong>${event.delta>0?'+':''}${event.delta} · ${event.energy}/${MAX_ENERGY}</strong></div>`).join('') : '<p class="quiet">当天还没有精神力变化记录。</p>'}` : '<p>这一天还没有记录。</p>'}</section></div>`;
}
function drawEnergy() {
  const canvas = app.querySelector('.chart');
  if (!canvas) return;
  const {width,height} = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx || width < 40) return;
  ctx.scale(ratio,ratio);
  const start = new Date(`${page.selected}T00:00:00`).getTime();
  const next = new Date(`${page.selected}T00:00:00`);
  next.setDate(next.getDate()+1);
  const end = next.getTime();
  const firstPoint = saved.events.findLast(event=>event.time<start)?.energy ?? START_ENERGY;
  const slices = saved.events.filter(event=>event.time>=start && event.time<end);
  const x = value => 29 + (width-47)*(value-start)/(end-start);
  const y = energy => 11 + (height-40)*(1-energy/MAX_ENERGY);
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#68666b';
  ctx.strokeStyle = '#ffffffb8';
  for (const tick of [0,MAX_ENERGY/2,MAX_ENERGY]) {
    ctx.beginPath(); ctx.moveTo(29,y(tick)); ctx.lineTo(width-18,y(tick)); ctx.stroke(); ctx.fillText(String(tick),4,y(tick)+4);
  }
  for (const [time,label] of [[start,'00:00'],[(start+end)/2,'12:00'],[end,'24:00']]) ctx.fillText(label,Math.min(width-34,x(time)-10),height-7);
  ctx.beginPath(); ctx.strokeStyle='#3b3a41'; ctx.lineWidth=3;
  let energy = firstPoint;
  ctx.moveTo(x(start),y(energy));
  for (const event of slices) {
    ctx.lineTo(x(event.time),y(energy));
    energy=event.energy;
    ctx.lineTo(x(event.time),y(energy));
  }
  ctx.lineTo(x(Math.min(end,Date.now())),y(energy)); ctx.stroke();
}

function openDialog(type) {
  const levels = levelNames.map((_, index) => {
    const level = index + 1;
    const available = availableLevels.has(level);
    const selected = level === activeLevel;
    let name = levelName(level, false);
    if (selected) name = '✓　' + name;
    if (!available) name += ' · 待完善';
    return button(name,'choose-level',
      {className:'button outline', id:level, disabled:!available, pressed:selected});
  }).join('');
  dialog.lang = 'zh-CN';
  dialog.innerHTML = type === 'level'
    ? `<h2 id="dialog-title">选择 HSK 等级</h2><div class="level-options">${levels}</div><div class="row actions">${outline(`查看${levelName(activeLevel, false)}词网`,'library')}${button('关闭','close-dialog',{className:'muted-button'})}</div>`
    : `<h2 id="dialog-title">邀请朋友一起玩</h2><p>好友功能筹备中。</p>${primary('知道了','close-dialog')}`;
  dialog.showModal();
}

function reviewInterface() {
  return page.name === 'lesson' && page.lesson?.mode === 'review';
}

function render(focusMain = false) {
  const scrollTop = focusMain ? 0 : app.querySelector('.pearl-main')?.scrollTop || 0;
  activePuppyViewer?.dispose();
  activePuppyViewer = undefined;
  puppyDrag = undefined;
  settle();
  displayedPetState=petStatus().line;
  if (page.lesson) lesson=page.lesson;
  if (page.game) game=page.game;
  const cardOpen = page.name === 'lesson' && lesson.index < lesson.ids.length;
  app.className = cardOpen ? 'card-screen' : page.name === 'cover' ? 'pearl-cover' :
    page.name === 'home' ? 'flow-screen home-screen' : 'flow-screen';
  if (isRecordsScreen()) app.classList.add('records-screen');
  if (page.name === 'cover') app.innerHTML = coverView();
  else {
    const views = {home:pearlHome,lesson:lessonView,detail:detailView,word:wordView,practice:practiceMenu,game:gameView,records:pearlRecords,record:recordView,checkins:calendarView,library:libraryView};
    app.classList.add('pearl-app');
    app.innerHTML = pearlLayout(views[page.name](),cardOpen);
    app.querySelector('.pearl-main').scrollTop = scrollTop;
    if (page.name === 'checkins') drawEnergy();
    if (page.name === 'game') drawPracticePicture();
  }
  if (focusMain) {
    window.scrollTo(0,0);
    app.querySelector('#main').focus({preventScroll:true});
  }
}

const studyInterface = () => ['lesson','detail','word'].includes(page.name)
  || (page.name === 'record' && page.id === 'sentences');

const puppyGestures = new WeakMap();
let puppyDrag;
let activePuppyViewer;

function puppyGesture(pet) {
  if (!puppyGestures.has(pet)) puppyGestures.set(pet, {angle:0, taps:0, lastTap:-Infinity});
  return puppyGestures.get(pet);
}

function openPuppyViewer(pet, state) {
  if (state.viewer === undefined) {
    state.viewer = createPuppyViewer(pet);
    if (state.viewer) activePuppyViewer = state.viewer;
  }
  return state.viewer;
}

function turnPuppy(pet, angle) {
  const direction = angle >= .28 ? 'right' : angle <= -.28 ? 'left' : 'front';
  const tilt = direction === 'front' ? angle * 75 : (angle - Math.sign(angle)) * 38;
  pet.style.setProperty('--pup-turn', `${tilt}deg`);
  pet.style.setProperty('--pup-shift', `${angle * 9}%`);
  pet.dataset.direction = direction;
}

function patPuppy(pet, event) {
  const state = puppyGesture(pet);
  if (event.detail && state.suppressClick) {
    state.suppressClick = false;
    return;
  }
  if (pet.classList.contains('rolling')) return;

  const now = performance.now();
  state.taps = now - state.lastTap <= 500 ? state.taps + 1 : 1;
  state.lastTap = now;
  clearTimeout(state.reaction);
  state.angle = 0;
  if (state.taps === 2) {
    state.viewer?.reset();
    pet.classList.remove('patted');
    delete pet.dataset.direction;
    pet.style.removeProperty('--pup-turn');
    pet.style.removeProperty('--pup-shift');
    return;
  }
  turnPuppy(pet, 0);
  pet.classList.add('patted');
  const rolling = state.taps === 4;
  if (rolling) {
    state.taps = 0;
    pet.classList.add('rolling');
  } else if (state.taps === 1 && pet.dataset.id === 'speaks') {
    handleSpeech(petStatus().line);
  }
  state.reaction = setTimeout(() => pet.classList.remove('patted', 'rolling'), rolling ? 1500 : 1100);
}

app.addEventListener('pointerdown', event => {
  const pet = event.target.closest('.puppy-stage');
  if (!pet || !event.isPrimary || event.button !== 0) return;
  const state = puppyGesture(pet);
  state.suppressClick = false;
  if (pet.classList.contains('rolling')) return;
  puppyDrag = {
    pet, state, id:event.pointerId,
    x:event.clientX, y:event.clientY, lastX:event.clientX, lastY:event.clientY,
    angle:state.angle, moved:false,
  };
  pet.setPointerCapture(event.pointerId);
});

app.addEventListener('pointermove', event => {
  const drag = puppyDrag;
  if (!drag || drag.id !== event.pointerId) return;
  const {pet, state} = drag;
  const distance = event.clientX - drag.x;
  if (!drag.moved && Math.hypot(distance, event.clientY - drag.y) < 5) return;
  if (!drag.moved) {
    drag.moved = true;
    state.taps = 0;
    state.lastTap = -Infinity;
    state.suppressClick = true;
    clearTimeout(state.reaction);
    pet.classList.remove('patted');
    pet.classList.add('dragging');
    openPuppyViewer(pet, state);
  }
  if (state.viewer) {
    state.viewer.turn(event.clientX - drag.lastX, event.clientY - drag.lastY, true);
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
  } else {
    state.angle = Math.max(-1, Math.min(1, drag.angle + distance / 32));
    turnPuppy(pet, state.angle);
  }
});

function finishPuppyDrag(event) {
  const drag = puppyDrag;
  if (!drag || drag.id !== event.pointerId) return;
  puppyDrag = undefined;
  if (!drag.moved) return;
  const {pet, state} = drag;
  if (event.type !== 'pointerup') state.angle = drag.angle;
  pet.classList.remove('dragging');
  if (state.viewer) state.viewer.finishDrag();
  else turnPuppy(pet, state.angle);
}

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  app.addEventListener(type, finishPuppyDrag);
}

const puppyArrowTurns = {ArrowLeft:[-18,0], ArrowRight:[18,0], ArrowUp:[0,-18], ArrowDown:[0,18]};
app.addEventListener('keydown', event => {
  const pet = event.target.closest('.puppy-stage');
  const turn = puppyArrowTurns[event.key];
  if (!pet || !turn || pet.classList.contains('rolling')) return;
  const viewer = openPuppyViewer(pet, puppyGesture(pet));
  if (!viewer) return;
  event.preventDefault();
  viewer.turn(...turn);
});

function handleSpeech(key) {
  const text = entries.get(key)?.display_word ?? key;
  if (activeClip) {
    activeClip.pause();
    activeClip = null;
  }
  const encoded = speechPack[key] ?? speechPack[text];
  if (encoded && typeof Audio === 'function') {
    clearTimeout(audioTimer);
    window.speechSynthesis?.cancel();
    const player = new Audio(encoded);
    activeClip = player;
    player.play().catch(()=>{
      if (activeClip !== player) return;
      activeClip = null;
      speakWithBrowser(text);
    });
    return;
  }
  speakWithBrowser(text);
}
function speakWithBrowser(text) {
  const englishInterface = page.name === 'game' || studyInterface();
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    toast(englishInterface?'Speech is unavailable in this browser.':'当前浏览器没有语音功能。');
    return;
  }
  const engine = window.speechSynthesis;
  clearTimeout(audioTimer);
  engine.cancel();
  const item = new SpeechSynthesisUtterance(text);
  item.lang = 'zh-CN';
  const voices = engine.getVoices();
  const voice = voices.find(v=>/^zh[-_]CN$/i.test(v.lang)) || voices.find(v=>/^zh[-_](Hans|CN)/i.test(v.lang));
  if (voice) item.voice = voice;
  item.rate = 0.83;
  item.onstart = () => clearTimeout(audioTimer);
  item.onerror = (event) => {
    if (['canceled','interrupted'].includes(event.error)) return;
    clearTimeout(audioTimer);
    toast(englishInterface?'Audio could not play. Check your Mandarin voice settings.':'语音播放失败，请检查浏览器普通话语音。');
  };
  audioTimer = setTimeout(()=>toast(englishInterface?'Audio has not started. Check your Mandarin voice settings.':'语音暂未播放，请检查浏览器普通话语音。'),2400);
  engine.speak(item);
}
function toggleSaved(collection,id) {
  const adding = !saved[collection][id];
  if (adding) saved[collection][id] = Date.now();
  else delete saved[collection][id];
  persist(); render(); toast(studyInterface() ? (adding?'Saved':'Removed from saved items') : (adding?'已收藏':'已取消收藏'));
}

const actions = {
  ...practiceActions,
  rail: () => {modeSidebarOpen=!modeSidebarOpen; render();},
  browse: id => browseCard(Number(id)),
  recent: id => {page.tab=Number(id); render();},
  home,
  cover: () => { page={name:'cover'}; historyStack=[]; render(true); },
  back,
  level: () => openDialog('level'),
  invite: () => openDialog('invite'),
  'close-dialog': () => dialog.close(),
  'choose-level': id => {
    const level = Number(id);
    if (!availableLevels.has(level)) return;
    dialog.close();
    if (level === activeLevel) return;
    activeLevel = saved.level = level;
    persist();
    home();
    toast(`当前使用 HSK ${levelName(level, false)}`);
  },
  'pet-pat': (_, control, event) => patPuppy(control, event),
  'go-feed': () => { checkinOpen=true; home(); },
  feed: () => {
    if (saved.snacks < 1) return;
    settle();
    saved.snacks--;
    const before=saved.energy;
    energyEvent(1,'喂小狗零食');
    persist();
    checkinOpen=true;
    render();
    app.querySelector('.puppy-stage')?.classList.add('fed');
    toast(saved.energy>before?'谢谢你的零食！ · 精神力 +1':'谢谢你的零食！ · 精神力已满');
  },
  library: () => { dialog.close(); go('library'); },
  sign: () => {
    settle();
    const key = dateKey();
    if (!saved.signins[key]) {
      saved.signins[key] = Date.now();
      const before = saved.energy;
      energyEvent(1,'签到'); persist();
      toast(saved.energy === before?'签到成功 · 精神力已满':'签到成功 · 小狗精神力 +1');
    }
    checkinOpen = true; render();
  },
  'start-learn': () => beginLesson('learn'),
  'start-review': () => beginLesson('review'),

  'switch-mode': switchMode,
  'sidebar-personal': id => openPersonalPage(id,true),
  'preview-review': () => {
    const word = ['吃','点','收到','倒','恢复'][activeLevel - 1];
    const words = levelEntries();
    const sample = words.find(entry => entry.display_word === word) ?? words[0];
    beginLesson('review',[sample.id],true);
  },
  'cover-learn': () => { home(); beginLesson('learn'); },
  'cover-review': () => { home(); beginLesson('review'); },
  'cover-game': () => { home(); actions['practice-menu'](); },
  flip: flipCard,
  expand: () => { lesson.expanded=!lesson.expanded; render(); },
  complete: () => finishWord(true),
  again: () => finishWord(false),
  pinyin: () => { saved.pinyin=!saved.pinyin; persist(); render(); },
  english: () => { saved.english=!saved.english; persist(); render(); },
  speak: handleSpeech,
  detail: id => {
    if (page.name === 'lesson') {
      const copy = app.querySelector('.face-back .flash-copy');
      if (copy) page.cardReturn = {id, scrollTop:copy.scrollTop};
    }
    go('detail',{id, activity:modeOf(), fromRecords:isRecordsScreen(), personalSidebar:page.personalSidebar});
  },
  word: id => go('word',{id, activity:modeOf(), fromRecords:isRecordsScreen(), personalSidebar:page.personalSidebar}),
  records: () => openPersonalPage('records'),
  record: id => go('record',{id, personalSidebar:page.personalSidebar}),
  'favorite-word': id => toggleSaved('favoriteWords',id),
  'favorite-example': id => toggleSaved('favoriteExamples',id),
  'review-favorites': () => beginLesson('review',shuffled(Object.keys(saved.favoriteWords).filter(id=>entries.has(id))).slice(0,6)),
  checkins: () => openPersonalPage('checkins'),
  'month-prev': () => moveMonth(-1),
  'month-next': () => moveMonth(1),
  'pick-day': id => { page.selected=id; render(); },
};

function moveMonth(amount) {
  const date = new Date(page.year,page.month+amount,1);
  page.year=date.getFullYear(); page.month=date.getMonth(); page.selected=dateKey(date);
  render();
}

document.addEventListener('click',event=>{
  const control = event.target.closest('button[data-action]');
  if (!control) {
    if (event.target.closest('.flash-face:not([inert])')) flipCard();
    return;
  }
  if (control.disabled) return;
  const {action,id} = control.dataset;
  const originalPage = page;
  const insideDialog = dialog.contains(control);
  actions[action]?.(id, control, event);
  if (!insideDialog && !dialog.open && originalPage === page && !control.isConnected) {
    const controls = [...app.querySelectorAll('button[data-action]:enabled')].filter(button=>!button.closest('[inert]'));
    const replacement = controls.find(button=>button.dataset.action===action && button.dataset.id===id);
    const next = action==='game-check' ? controls.find(button=>button.dataset.action==='game-next') : action==='pair-pick' ? controls.find(button=>button.dataset.action==='pair-pick') : action==='flip' ? controls.find(button=>button.dataset.action==='complete') : null;
    (replacement ?? next)?.focus({preventScroll:true});
  }
});
window.addEventListener('resize',()=>{ if (page.name==='checkins') drawEnergy(); });
function refreshPetClock() {
  const changedEnergy=settle();
  if (['home','checkins'].includes(page.name) && (changedEnergy || petStatus().line !== displayedPetState)) render();
}
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refreshPetClock(); });
setInterval(refreshPetClock,60000);
persist();
render();
bindPracticeSorting();
