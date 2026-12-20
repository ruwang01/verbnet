'use strict';

const practiceBanks = {
  1: {questions:practiceQuestions, glosses:practiceGlosses, pairBank, animalQuestions},
  2: levelTwoPractice,
  3: levelThreePractice,
  4: levelFourPractice,
  5: levelFivePractice,
  6: levelSixPractice,
};
const practiceRoundSize = 4;
const practiceData = () => practiceBanks[activeLevel];
const hasSpeech = () => ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window)
  || (typeof Audio === 'function' && practiceData().questions.hear.every(question => speechPack[question.audio]));

function practiceGloss(word) {
  const gloss = practiceData().glosses[word];
  if (gloss) return gloss;
  const pattern = practicePatterns.get(activeLevel).get(word);
  return [pattern.pinyin, pattern.en];
}

const practiceHeading = (title, sub='') => heading(title,sub);
const practiceLines = {
  match:'M3 5H9V11H3ZM15 13H21V19H15ZM9 8H15Q18 8 18 11V13',
  animals:'M6 16Q12 5 18 16Q22 23 12 20Q2 23 6 16ZM4 9a1.6 2 0 1 0 .1 0M9 3a1.6 2 0 1 0 .1 0M15 3a1.6 2 0 1 0 .1 0M20 9a1.6 2 0 1 0 .1 0',
  pairs:'M3 5H11V18H3ZM14 7L19 5L22 17L15 19Z',
  order:'M4 6H16M4 12H13M4 18H10M18 10V21M15 18L18 21L21 18',
  replace:'M3 8H21L17 4M21 16H3L7 20',
  transfer:'M12 21V11M12 11L5 4M5 10V4H11M12 11L19 4M13 4H19V10',
  picture:'M3 4H21V20H3ZM3 17L9 11L13 15L16 12L21 17M15 8H16',
  hear:'M3 15V11A9 9 0 0 1 21 11V15M3 12H7V20H3ZM21 12H17V20H21Z'
};
function practiceMenu() {
  const cards = Object.entries(practiceTypes).map(([key, type]) => {
    const available = key !== 'hear' || hasSpeech();
    const count = key === 'pairs' ? '6 pairs' : key === 'animals' ? `${practiceRoundSize} challenges` : `${practiceRoundSize} questions`;
    const body = `<span class="practice-icon ${type.tone}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${practiceLines[key]}"/></svg></span><span class="practice-mode-copy"><strong lang="zh-CN">${type.zh}</strong><span>${type.title}</span><small>${type.description}</small></span><span class="practice-mode-count">${available ? count : 'Audio unavailable'}</span>`;
    return button(body,'start-practice',{className:'practice-mode',id:key,disabled:!available});
  }).join('');
  return `<div lang="en">${practiceHeading('练习','选择一种题型，整轮全对可以获得一份小狗零食。')}<div class="practice-modes">${cards}</div></div>`;
}

function scramble(question) {
  const random = shuffled(question.choices);
  if (random.every((word,index)=>word===question.answers[index])) random.push(random.shift());
  return random;
}

function beginPractice(type) {
  if (!practiceTypes[type] || (type==='hear' && !hasSpeech())) return;
  const bank = practiceData();
  if (type === 'animals') {
    game = {type, board:makeAnimalBoard(), phase:'board', index:0, questions:shuffled(bank.animalQuestions).slice(0,practiceRoundSize), selected:null, wrongCount:0, done:false, awarded:false};
  } else if (type === 'pairs') {
    const words = shuffled(bank.pairBank).slice(0,6);
    const tiles = words.flatMap(word=>[{id:`zh-${word}`,side:'zh',word},{id:`en-${word}`,side:'en',word}]);
    game = {type, tiles:shuffled(tiles), cleared:[], selected:[], mismatch:[], attempts:0, done:false, awarded:false};
  } else {
    const questions = shuffled(bank.questions[type]).slice(0,practiceRoundSize)
      .map(q=>({...q,choices:shuffled(q.choices)}));
    game = {type, questions,index:0, selected:[], checked:false, score:0, wrong:[], done:false, awarded:false};
    if (type === 'order') game.tiles = scramble(questions[0]);
  }
  go('game',{game});
}

function practiceOption(word) {
  const [pinyin,english] = practiceGloss(word);
  return `<strong lang="zh-CN">${safe(word)}</strong>${saved.gamePinyin ? `<small lang="zh-Latn">${safe(pinyin)}</small>` : ''}${saved.gameEnglish ? `<small lang="en">${safe(english)}</small>` : ''}`;
}

function practiceHints() {
  return `<div class="row game-hints" aria-label="Option hints">${button('Pīn','game-pinyin',{className:'button soft',label:'Pinyin',pressed:saved.gamePinyin})}${button('EN','game-english',{className:'button soft',label:'English',pressed:saved.gameEnglish})}</div>`;
}

function completePractice(perfect) {
  if (game.done) return;
  game.done = true;
  recordStudy();
  if (perfect) {
    saved.snacks++;
    game.awarded = true;
  }
  persist();
  render(true);
}

function practiceResults() {
  const pairs = game.type === 'pairs';
  const animals = game.type === 'animals';
  const result = pairs ? `${game.cleared.length} pairs cleared` : animals ? `${game.index} animal challenges cleared` : `${game.score} / ${game.questions.length} correct`;
  const mistakes = pairs && game.attempts ? `<p>${game.attempts} ${game.attempts === 1 ? 'mismatch' : 'mismatches'} this round. Try a clean round to earn a treat.</p>` : animals && game.wrongCount ? `<p>You finished all the challenges. Answer each one on the first try to earn a treat.</p>` : '';
  const corrections = game.wrong?.length ? `<ul class="practice-corrections">${game.wrong.map(q=>`<li>${safe(q.feedback)}</li>`).join('')}</ul>` : '';
  const reward = game.awarded ? `<div class="treat-reward"><span class="treat-biscuit" aria-hidden="true"></span><div><strong>Perfect round · 1 puppy treat</strong><p>Saved in your treat pouch. Feed your puppy whenever you like.</p></div></div>` : '';
  return `<div lang="en">${practiceHeading('本轮完成','Round complete')}<section class="sheet game-results"><h2>${result}</h2>${mistakes}${corrections}${reward}<div class="row actions">${game.awarded ? primary('Go feed your puppy','go-feed') : ''}${button('Play this mode again','start-practice',{className:'button outline',id:game.type})}${outline('Choose a different mode','practice-menu')}</div></section></div>`;
}

function pairBoard() {
  const tiles = game.tiles.map(tile=>{
    const cleared = game.cleared.includes(tile.word);
    const selected = game.selected.includes(tile.id);
    const mismatch = game.mismatch.includes(tile.id);
    const inner = tile.side === 'zh' ? practiceOption(tile.word) : `<strong lang="en">${safe(practiceGloss(tile.word)[1])}</strong>`;
    return button(inner,'pair-pick',{id:tile.id,className:`pair-tile ${tile.side}${cleared?' cleared':''}${mismatch?' mismatch':''}`,pressed:selected,disabled:cleared || Boolean(game.mismatch.length)});
  }).join('');
  return `<section class="sheet game pair-game"><div class="row spread"><h2>Match and clear the cards</h2><span class="tag">${game.cleared.length} / ${game.tiles.length/2} pairs</span></div><p>Tap a Chinese phrase and its English meaning.</p>${practiceHints()}<div class="pair-grid">${tiles}</div><p class="quiet pair-status" role="status">${game.mismatch.length?'Those cards do not match.':game.selected.length?'Choose its match.':game.cleared.length?'Pair cleared. Find another.':'Choose a card to start.'}</p></section>`;
}

function sortableTiles() {
  return `<p id="sort-help" class="quiet">Drag tiles to move them. With a keyboard, use the arrow keys on a tile.</p><div class="sort-board" role="group" aria-label="Word tiles" aria-describedby="sort-help">${game.tiles.map((word,index)=>`<button type="button" class="sort-tile game-option ${game.checked && game.correct?'sorted':''}" data-tile="${index}" aria-describedby="sort-help"${game.checked?' disabled':''}><span class="sort-grip" aria-hidden="true">⠿</span>${practiceOption(word)}</button>`).join('')}</div>`;
}

function practiceQuestionView() {
  const q = game.questions[game.index];
  const number = game.index + 1;
  const type = game.type;
  const feedback = game.checked ? `<p class="feedback ${game.correct?'':'wrong'}" role="status"><strong>${game.correct?'Correct.':'Take another look.'}</strong> ${safe(q.feedback)}</p>` : '';
  const optionCards = `<div class="option-grid practice-options">${q.choices.map(value=>{
    const mark = game.checked ? (q.answers.includes(value) ? ' ok' : game.selected.includes(value) ? ' bad' : '') : '';
    return button(practiceOption(value),'option',{className:`option game-option practice-option${mark}`,id:value,pressed:game.selected.includes(value),disabled:game.checked});
  }).join('')}</div>`;
  const replacement = q.line ? `<div class="practice-sentence" lang="zh-CN" aria-label="Current sentence">${safe(q.line[0])}<span class="${game.selected.length?'new-word':''}">${safe(game.selected[0] ?? q.line[1])}</span>${safe(q.line[2])}</div>` : '';
  const model = q.model ? `<div class="practice-model"><small>Familiar sentence</small><strong lang="zh-CN">${safe(q.model)}</strong></div>` : '';
  return `<div class="bar" aria-hidden="true"><i style="width:${number/game.questions.length*100}%"></i></div><section class="sheet game practice-question">
    ${q.target ? `<div class="practice-target mode-headword" lang="zh-CN">${safe(q.target)}</div>` : ''}${model}<h2>${safe(q.prompt)}</h2>${replacement}
    ${q.image ? `<canvas class="practice-picture" data-scene="${safe(q.image)}" width="640" height="282" role="img" aria-label="${safe(q.alt)}">${safe(q.alt)}</canvas>` : ''}
    ${q.audio ? `<div class="row">${speakButton(q.audio,'Play prompt audio')}${outline('Audio unavailable? Choose a different mode','practice-menu')}</div>` : ''}
    ${practiceHints()}${type === 'order' ? sortableTiles() : optionCards}
    ${feedback}<div class="row actions">${game.checked ? primary(number === game.questions.length?'See results':'Next question','game-next') : primary('Check answer','game-check',type !== 'order' && !game.selected.length)}</div></section>`;
}

function gameView() {
  if (game.done) return practiceResults();
  const {title,zh} = practiceTypes[game.type];
  const subtitle = game.type === 'pairs' || game.type === 'animals' ? levelTitle() : `${levelTitle()} · Question ${game.index+1} of ${game.questions.length}`;
  const board = game.type==='pairs' ? pairBoard() : game.type==='animals' ? animalBoardView() : practiceQuestionView();
  return `<div lang="en"><div class="practice-game-heading">${practiceHeading(zh,title+" · "+subtitle)}</div>${board}</div>`;
}

const ANIMAL_WIDTH = 5;
const animalTiles = [['🐶','Dog'],['🐱','Cat'],['🐼','Panda'],['🦊','Fox'],['🐰','Rabbit']];

function animalMatches(board) {
  const hits=new Set();
  for (const stride of [1,ANIMAL_WIDTH]) {
    for(let track=0;track<ANIMAL_WIDTH;track++) {
      const base=stride===1?track*ANIMAL_WIDTH:track;
      let start=0;
      while(start<ANIMAL_WIDTH) {
        const value=board[base+start*stride];
        let next=start+1;
        while(next<ANIMAL_WIDTH && board[base+next*stride]===value) next++;
        if(value!=null && next-start>=3) {
          for(let cursor=start;cursor<next;cursor++) hits.add(base+cursor*stride);
        }
        start=next;
      }
    }
  }
  return hits;
}

function swappedAnimals(board,first,second) {
  const copy=[...board];
  [copy[first],copy[second]]=[copy[second],copy[first]];
  return copy;
}

function animalMove(board) {
  for(let index=0;index<board.length;index++) {
    const neighbours=[];
    if(index%ANIMAL_WIDTH<ANIMAL_WIDTH-1) neighbours.push(index+1);
    if(index+ANIMAL_WIDTH<board.length) neighbours.push(index+ANIMAL_WIDTH);
    for(const next of neighbours) {
      if(board[index]!==board[next] && animalMatches(swappedAnimals(board,index,next)).size) return [index,next];
    }
  }
  return null;
}

function makeAnimalBoard() {
  // The top-left pattern guarantees one legal opening move without a pre-existing match.
  const order=shuffled(animalTiles.map((_,index)=>index));
  const starter=new Map([[0,order[0]],[1,order[1]],[2,order[0]],[6,order[0]]]);
  const board=[];
  for(let i=0;i<ANIMAL_WIDTH**2;i++) {
    const allowed=order.filter(value=>{
      const future=starter.get(i+1);
      return !(i%ANIMAL_WIDTH>=2 && board[i-1]===value && board[i-2]===value)
        && !(i>=2*ANIMAL_WIDTH && board[i-ANIMAL_WIDTH]===value && board[i-2*ANIMAL_WIDTH]===value)
        && !(i%ANIMAL_WIDTH>0 && i%ANIMAL_WIDTH<ANIMAL_WIDTH-1 && future===value && board[i-1]===value);
    });
    board.push(starter.get(i) ?? shuffled(allowed)[0]);
  }
  return board;
}

function refillAnimals(board) {
  let next=[...board];
  for(let cascade=0;cascade<12;cascade++) {
    for(let col=0;col<ANIMAL_WIDTH;col++) {
      const kept=[];
      for(let row=0;row<ANIMAL_WIDTH;row++) {
        const value=next[row*ANIMAL_WIDTH+col];
        if(value!=null) kept.push(value);
      }
      while(kept.length<ANIMAL_WIDTH) kept.unshift(Math.floor(Math.random()*animalTiles.length));
      for(let row=0;row<ANIMAL_WIDTH;row++) next[row*ANIMAL_WIDTH+col]=kept[row];
    }
    const hits=animalMatches(next);
    if(!hits.size) return animalMove(next) ? next : makeAnimalBoard();
    for(const index of hits) next[index]=null;
  }
  return makeAnimalBoard();
}

function animalBoardView() {
  const locked=game.phase!=='board';
  const question=game.questions[game.index];
  const tiles=game.board.map((value,index)=>{
    const animal=value==null?['','Cleared space']:animalTiles[value];
    const highlight=game.hint?.includes(index)?' hinted':'';
    return button(`<span aria-hidden="true">${animal[0]}</span>`,'animal-swap',{id:index,className:`animal-tile animal-${value ?? 'empty'}${highlight}`,label:`${animal[1]}, row ${Math.floor(index/ANIMAL_WIDTH)+1}, column ${index%ANIMAL_WIDTH+1}`,pressed:game.selected===index,disabled:locked || value==null});
  }).join('');
  const gate=game.phase==='question'?`<section class="animal-gate" aria-labelledby="animal-gate-title"><div class="animal-question"><span class="tag">Animal match · Challenge ${game.index+1} of ${game.questions.length}</span><p class="practice-target mode-headword" lang="zh-CN">${safe(question.target)}</p><h2 id="animal-gate-title" tabindex="-1">${safe(question.prompt)}</h2>
    <div class="option-grid practice-options">${question.choices.map(word=>button(practiceOption(word),'animal-option',{className:`option practice-option${game.answered && question.answers.includes(word)?' ok':''}${game.tried.includes(word)?' bad':''}`,id:word,pressed:game.choice===word,disabled:game.answered || game.tried.includes(word)})).join('')}</div>
    ${game.answered?`<p class="feedback" role="status">${safe(question.feedback)}</p>`:game.tried.length?'<p class="feedback wrong" role="status">Not quite. Try another card to continue.</p>':''}
    <div class="row actions">${game.answered?primary(game.index+1===game.questions.length?'See results':'Continue matching','animal-continue'):primary('Check answer','animal-answer',!game.choice)}</div></div></section>`:'';
  return `<section class="sheet animal-game"><div class="row spread"><div><h2>Match three animals</h2><p>Swap two neighbouring animals. Make a line of three or more of the same animal to unlock a question.</p></div><span class="tag">${game.index} / ${game.questions.length} challenges</span></div>${practiceHints()}
    <div class="animal-layout${gate?' animal-gated':''}"><div class="animal-grid" role="group" aria-label="Animal game board"${gate?' inert':''}>${tiles}</div>${gate}</div>
    ${locked?'':`<div class="row spread animal-tools">${outline('Show a possible move','animal-hint')}<p class="quiet" role="status">${safe(game.message ?? 'Make a line of three matching animals.')}</p></div>`}</section>`;
}

function swapAnimalTile(value) {
  const tile=Number(value);
  if(game.phase!=='board' || !Number.isInteger(tile) || tile<0 || tile>=game.board.length) return;
  const first=game.selected;
  game.hint=null;
  if(first===null || first===tile) { game.selected=first===tile?null:tile; game.message='Choose a neighbouring animal.'; render(); return; }
  const distance=Math.abs(Math.floor(first/ANIMAL_WIDTH)-Math.floor(tile/ANIMAL_WIDTH))+Math.abs(first%ANIMAL_WIDTH-tile%ANIMAL_WIDTH);
  if(distance!==1) { game.selected=tile; game.message='Choose a neighbouring animal.'; render(); return; }
  game.selected=null;
  const changed=swappedAnimals(game.board,first,tile);
  const hits=animalMatches(changed);
  if(!hits.size) { game.message='That swap does not make a match. Try another pair.'; render(); return; }
  game.board=changed.map((animal,index)=>hits.has(index)?null:animal);
  game.phase='clearing';
  game.choice=null;
  game.tried=[];
  game.answered=false;
  const round=game;
  render();
  setTimeout(()=>{
    round.phase='question';
    if(page.game===round) {render(); app.querySelector('#animal-gate-title')?.focus({preventScroll:true});}
  },220);
}

function answerAnimalQuestion() {
  if(game.phase!=='question' || game.answered || !game.choice) return;
  if(game.questions[game.index].answers.includes(game.choice)) game.answered=true;
  else { game.wrongCount++; game.tried.push(game.choice); game.choice=null; }
  render();
  const next=game.answered ? '[data-action="animal-continue"]' : '[data-action="animal-option"]:enabled';
  app.querySelector(next)?.focus({preventScroll:true});
}

function continueAnimals() {
  if(game.phase!=='question' || !game.answered || game.done) return;
  game.index++;
  if(game.index===game.questions.length) { completePractice(game.wrongCount===0); return; }
  game.board=refillAnimals(game.board);
  game.phase='board';
  game.message='Nice work. Make another match.';
  render(true);
}

function pickPair(id) {
  if (game.done || game.mismatch.length) return;
  const tile = game.tiles.find(item=>item.id===id);
  if (!tile || game.cleared.includes(tile.word)) return;
  if (game.selected[0] === id) game.selected = [];
  else game.selected.push(id);
  if (game.selected.length < 2) { render(); return; }
  const first = game.tiles.find(item=>item.id===game.selected[0]);
  if (first.word === tile.word && first.side !== tile.side) {
    game.cleared.push(tile.word);
    game.selected=[];
    if (game.cleared.length*2 === game.tiles.length) completePractice(game.attempts === 0);
    else render();
    return;
  }
  game.attempts++;
  game.mismatch=[...game.selected];
  game.selected=[];
  const round=game;
  render();
  setTimeout(()=>{
    round.mismatch=[];
    if (page.game === round && !round.done) render();
  },480);
}

const practiceActions = {
  'practice-menu': () => { if (page.name!=='practice') go('practice'); },
  'start-practice': beginPractice,
  'pair-pick': pickPair,
  'animal-swap': swapAnimalTile,
  'animal-hint': () => { if(game.phase==='board') {game.selected=null; game.hint=animalMove(game.board); game.message='Swap the two highlighted animals.'; render();} },
  'animal-option': choice => { if(game.phase==='question' && !game.answered && !game.tried.includes(choice)) { game.choice=choice; render(); } },
  'animal-answer': answerAnimalQuestion,
  'animal-continue': continueAnimals,
  'game-pinyin': () => { saved.gamePinyin=!saved.gamePinyin; persist(); render(); },
  'game-english': () => { saved.gameEnglish=!saved.gameEnglish; persist(); render(); },
  option: value => {
    if (game.done || game.checked) return;
    if (game.selected.includes(value)) game.selected=game.selected.filter(word=>word!==value);
    else if (game.type==='match') game.selected.push(value);
    else game.selected=[value];
    render();
  },
  'game-check': () => {
    if (game.done || game.checked) return;
    const {answers} = game.questions[game.index];
    if (game.type!=='order' && !game.selected.length) return;
    game.correct = game.type==='order' ? answers.every((value,index)=>value===game.tiles[index]) : game.selected.length===answers.length && answers.every(value=>game.selected.includes(value));
    game.checked=true;
    if (game.correct) game.score++;
    else game.wrong.push(game.questions[game.index]);
    render();
  },
  'game-next': () => {
    if (game.done || !game.checked) return;
    game.index++;
    if (game.index===game.questions.length) { completePractice(game.score===game.questions.length); return; }
    game.checked=false;
    game.selected=[];
    if (game.type==='order') game.tiles=scramble(game.questions[game.index]);
    render(true);
  },
};

function moveWordTile(from,to,keyboard = false) {
  if (page.name!=='game' || game.type!=='order' || game.checked || game.done || from===to || from<0 || from>=game.tiles.length || to<0 || to>=game.tiles.length) return;
  const [word] = game.tiles.splice(from,1);
  game.tiles.splice(to,0,word);
  render();
  if (keyboard) app.querySelector(`.sort-tile[data-tile="${to}"]`)?.focus({preventScroll:true});
}

function bindPracticeSorting() {
  let drag;
  function pointToTile(event) {
    const hit = document.elementFromPoint(event.clientX,event.clientY)?.closest('.sort-tile');
    if (hit) return hit;
    const board = app.querySelector('.sort-board');
    const rect = board.getBoundingClientRect();
    const {clientX:x,clientY:y} = event;
    if (x<rect.left || x>rect.right || y<rect.top || y>rect.bottom) return null;
    return [...board.querySelectorAll('.sort-tile')].reduce((near,tile)=>{
      const box=tile.getBoundingClientRect();
      const distance=Math.hypot(x-(box.left+box.width/2),y-(box.top+box.height/2));
      return distance<near.distance?{tile,distance}:near;
    },{tile:null,distance:Infinity}).tile;
  }
  function cleanup() {
    if (!drag) return;
    drag.tile.classList.remove('dragging');
    drag.over?.classList.remove('drop-target');
    drag.ghost?.remove();
    drag=null;
  }
  app.addEventListener('pointerdown',event=>{
    const tile=event.target.closest('.sort-tile');
    if (!tile || tile.disabled || !event.isPrimary || event.button!==0) return;
    const bounds=tile.getBoundingClientRect();
    drag={tile,id:event.pointerId,round:game,question:game.index,x:event.clientX,y:event.clientY,left:event.clientX-bounds.left,top:event.clientY-bounds.top,width:bounds.width,from:Number(tile.dataset.tile)};
    tile.setPointerCapture(event.pointerId);
  });
  app.addEventListener('pointermove',event=>{
    if (!drag || drag.id!==event.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(drag.x-event.clientX,drag.y-event.clientY)<5) return;
      drag.ghost=drag.tile.cloneNode(true);
      drag.ghost.classList.add('sort-ghost');
      drag.ghost.style.width=`${drag.width}px`;
      drag.ghost.setAttribute('aria-hidden','true');
      drag.ghost.tabIndex=-1;
      document.body.append(drag.ghost);
      drag.tile.classList.add('dragging');
    }
    drag.ghost.style.left=`${event.clientX-drag.left}px`;
    drag.ghost.style.top=`${event.clientY-drag.top}px`;
    drag.over?.classList.remove('drop-target');
    drag.over=pointToTile(event);
    drag.over?.classList.add('drop-target');
  });
  app.addEventListener('pointerup',event=>{
    if (!drag || drag.id!==event.pointerId) return;
    const {from,ghost,round,question}=drag;
    const to=ghost ? Number(pointToTile(event)?.dataset.tile ?? from) : from;
    cleanup();
    if (page.game===round && game.index===question) moveWordTile(from,to);
  });
  app.addEventListener('pointercancel',cleanup);
  app.addEventListener('lostpointercapture',cleanup);
  app.addEventListener('keydown',event=>{
    const tile=event.target.closest('.sort-tile');
    const delta={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
    if (!tile || tile.disabled || !delta) return;
    event.preventDefault();
    const from=Number(tile.dataset.tile);
    moveWordTile(from,from+delta,true);
  });
}

function drawPracticePicture() {
  const canvas = app.querySelector('.practice-picture');
  if (!canvas) return;
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  const scene=canvas.dataset.scene;
  function box(x,y,w,h,r,color) {
    ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fillStyle=color; ctx.fill();
  }
  function oval(x,y,rx,ry,color,angle=0) {
    ctx.beginPath(); ctx.ellipse(x,y,rx,ry,angle,0,Math.PI*2); ctx.fillStyle=color; ctx.fill();
  }
  function line(points,color,width) {
    ctx.beginPath(); ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle=color; ctx.lineWidth=width; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.stroke();
  }
  function fill(points,color) {
    ctx.beginPath(); ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath(); ctx.fillStyle=color; ctx.fill();
  }
  const navy='#263855', blue='#4878c1', skin='#eab688', paper='#fff9ec';
  const night=scene==='sleep';
  const gradient=ctx.createLinearGradient(0,0,640,282);
  gradient.addColorStop(0,night?'#dce3fc':'#edf7ff'); gradient.addColorStop(1,night?'#c7d8f8':'#d8e8fe');
  box(0,0,640,282,0,gradient);
  oval(320,248,212,15,'#a2b8db55');
  if (scene === 'sweep') {
    box(0,184,640,98,0,'#ead7c3');
    line([[0,233],[640,233]],'#d9b99a',3);
    line([[400,42],[305,157]],'#9e6c46',13);
    fill([[297,148],[324,168],[292,209],[255,185]],'#ce9b53');
    line([[297,152],[315,167]],'#506d8d',7);
    for (const [x,y] of [[230,205],[321,217],[343,196],[367,211]]) {
      oval(x,y,13,5,'#b9783d',-.4);
      line([[x-8,y+3],[x+8,y-3]],'#785434',2);
    }
    line([[310,193],[325,189]],'#faf5ec',3);
    line([[314,205],[331,201]],'#faf5ec',3);
    return;
  }
  if (scene === 'card') {
    box(331,62,142,174,16,navy);
    box(345,76,114,61,9,'#cde9f6');
    line([[384,106],[396,118],[420,94]],'#397e70',7);
    for (const y of [152,174,196]) {
      for (const x of [363,397,431]) box(x,y,17,11,3,'#7996bc');
    }
    line([[104,193],[200,173],[278,147]],skin,25);
    box(217,109,126,72,10,blue);
    box(228,123,23,16,3,'#ffda91');
    line([[229,164],[290,164]],'#dcf1ff',4);
    oval(276,180,20,9,skin,-.3);
    return;
  }
  if (scene === 'leaves') {
    for (const x of [204,436]) {
      fill([[x-44,196],[x+44,196],[x+29,246],[x-29,246]],'#bd7855');
      box(x-48,190,96,16,6,'#df9d75');
      line([[x,189],[x,113]],'#548254',5);
      oval(x-21,140,26,12,'#57925e',.45);
      oval(x+19,151,24,11,'#70a870',-.5);
    }
    line([[436,119],[436,79]],'#548254',4);
    oval(422,96,20,9,'#a4ce62',.55);
    oval(452,83,22,10,'#a4ce62',-.55);
    line([[289,135],[349,135],[336,122]],navy,5);
    line([[349,135],[336,148]],navy,5);
    return;
  }
  if (scene === 'photo') {
    box(0,141,640,141,0,'#a1cae5');
    fill([[0,145],[120,70],[246,144],[374,56],[553,145]],'#78a794');
    oval(497,69,23,23,'#ffe3a0');
    line([[519,264],[418,231],[401,205]],skin,32);
    box(223,35,196,204,19,navy);
    box(235,50,172,170,10,'#eaf5fc');
    box(242,60,158,113,6,'#b4def3');
    fill([[244,142],[276,106],[309,134],[353,88],[395,140],[395,147],[244,147]],'#78a794');
    box(244,147,151,20,0,'#91c2df');
    oval(321,196,16,16,blue);
    oval(321,196,11,11,'#fff');
    return;
  }
  if (scene === 'umbrella') {
    fill([[154,214],[331,121],[352,159],[168,232]],blue);
    fill([[167,216],[339,138],[347,154],[167,230]],'#31598e');
    line([[168,222],[397,121],[431,106],[446,86],[434,73],[418,78]],navy,10);
    line([[292,160],[322,181]],'#9ab9ed',6);
    line([[528,84],[468,92],[441,91]],skin,24);
    oval(433,93,17,13,skin,-.35);
    return;
  }
  if (scene === 'window') {
    box(168,35,284,192,10,navy);
    box(179,46,262,169,4,'#b6d8f9');
    oval(375,88,22,22,'#ffe2a1');
    fill([[185,180],[250,126],[301,160],[335,141],[434,185],[434,208],[185,208]],'#85b99c');
    line([[309,47],[309,215]],navy,9);
    fill([[181,47],[267,70],[267,187],[181,215]],'#e7f3ff');
    line([[181,47],[267,70],[267,187],[181,215],[181,47]],navy,7);
    line([[260,125],[277,125]],'#48658d',5);
    line([[136,218],[200,177],[261,133]],skin,22);
    oval(263,132,14,11,skin,-.5);
    return;
  }
  if (scene === 'like') {
    box(231,25,171,223,20,navy);
    box(241,37,151,197,12,'#fff');
    box(250,51,133,84,6,'#bfdeef');
    fill([[251,119],[286,87],[319,113],[347,90],[382,116],[382,134],[251,134]],'#81b6a6');
    fill([[308,77],[308,106],[332,92]],'#fff');
    line([[255,151],[340,151]],'#bacce0',4);
    line([[255,164],[318,164]],'#bacce0',4);
    oval(348,198,20,20,blue);
    fill([[337,205],[337,194],[342,194],[349,185],[352,185],[354,189],[352,195],[361,195],[358,206]],'#fff');
    line([[472,240],[423,205],[369,200]],skin,20);
    oval(364,199,10,9,skin);
    return;
  }
  if (scene === 'soccer') {
    box(0,192,640,90,0,'#b0d7ac');
    line([[431,204],[431,75],[550,75],[550,204]],'#f6faff',10);
    for (const x of [451,471,491,511,531]) line([[x,82],[x,205]],'#dfeee2',2);
    for (const y of [103,127,151,175,199]) line([[437,y],[543,y]],'#dfeee2',2);
    line([[209,41],[254,114],[233,164]],blue,35);
    line([[231,169],[273,176]],navy,26);
    oval(319,169,29,29,'#fff');
    fill([[310,153],[327,152],[335,165],[325,177],[308,173]],navy);
    for (const [x,y] of [[297,156],[337,154],[321,191]]) oval(x,y,5,4,navy);
    line([[354,157],[375,151]],'#fff',3);
    line([[357,174],[386,170]],'#fff',3);
    return;
  }
  if (night) {
    oval(477,64,27,27,'#ffe8a6'); oval(488,54,22,22,'#ccd9f9');
    for (const [x,y] of [[425,63],[509,89],[529,47]]) { line([[x-4,y],[x+4,y]],'#f6f7ff',2); line([[x,y-4],[x,y+4]],'#f6f7ff',2); }
    box(165,100,26,136,9,navy); box(457,167,22,69,8,navy); box(174,187,305,38,12,navy);
    box(180,151,104,48,19,'#fff7ed'); oval(248,157,43,29,'#50394b'); oval(262,162,33,25,skin);
    line([[266,160],[270,163],[276,162]],'#795363',2.5); box(272,157,196,49,17,blue);
    box(274,157,192,12,6,'#8fb5ea'); line([[304,183],[438,183]],'#6593d3',3);
    return;
  }
  box(154,54,87,101,14,'#f8fbff'); box(163,63,69,83,7,'#bfd9fb');
  line([[197,64],[197,146]],'#edf6ff',5); line([[165,105],[229,105]],'#edf6ff',5);
  oval(210,84,13,13,'#f9daa1');
  box(421,183,47,34,8,'#e8b896');
  for (const [x,y] of [[426,171],[440,159],[456,166],[468,172]]) {
    line([[445,194],[x,y]],'#488d81',3); oval(x,y,11,5,'#589d8f',-.55);
  }
  oval(300,170,57,56,blue); box(271,137,72,69,19,blue);
  oval(307,113,29,31,skin); oval(305,83,33,18,navy); oval(281,96,11,21,navy);
  oval(322,110,2.6,2.6,navy); line([[326,120],[333,122],[328,125]],'#9b6c62',2);
  if (scene==='drink') {
    line([[326,153],[365,143],[356,121]],skin,14);
    ctx.save(); ctx.translate(347,105); ctx.rotate(-.55);
    fill([[-13,-15],[15,-15],[10,17],[-8,17]],'#f2fbff');
    fill([[-10,0],[13,0],[9,14],[-7,14]],'#60aaf4'); line([[-13,-15],[15,-15],[10,17],[-8,17],[-13,-15]],'#6889b5',2);
    ctx.restore();
  }
  box(172,195,298,14,7,'#9c664f'); box(191,208,10,33,4,navy); box(443,208,10,33,4,navy);
  if (scene==='read') {
    line([[281,160],[286,178],[299,171]],skin,13); line([[332,158],[358,175],[363,169]],skin,13);
    fill([[276,149],[315,159],[329,190],[288,178]],'#fef8e9'); fill([[315,159],[357,145],[370,173],[329,190]],paper);
    line([[315,160],[329,190]],'#416dab',3); line([[285,157],[311,164]],'#91a9c8',2); line([[324,165],[353,156]],'#91a9c8',2);
  }
  if (scene==='write') {
    fill([[322,173],[392,173],[403,194],[312,194]],paper);
    line([[331,181],[379,181]],'#aac1dc',2); line([[326,188],[376,188]],'#aac1dc',2);
    line([[328,153],[345,172],[365,177]],skin,13);
    line([[373,161],[356,186]],'#d48a37',5); line([[356,186],[353,190]],navy,3);
    oval(366,176,8,5,skin,-.35);
  }
}
