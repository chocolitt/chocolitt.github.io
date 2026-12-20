'use strict';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
function label(button, text) {
  button.title = text;
  button.setAttribute('aria-label', text);
}
function action(text, fn, cls = '', symbol = null) {
  const b = el('button', cls, symbol && cls === 'icon' ? '' : text);
  b.type = 'button';
  if (symbol) b.prepend(icon(symbol));
  label(b, text);
  b.onclick = fn;
  return b;
}
function read(key, fallback) {
  try { return localStorage.getItem('claudnt:' + key) ?? fallback; }
  catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem('claudnt:' + key, value); }
  catch { notify('Changes will only last in this tab.'); }
}
let toastTimer;
function notify(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2250);
}
let chats = [];
try {
  const saved = JSON.parse(read('chats', '[]'));
  if (Array.isArray(saved)) chats = saved.filter(c => typeof c.title === 'string' && Array.isArray(c.turns));
} catch {}
let current = null;
let pending = null;
let files = [];
let thinking = read('thinking', 'false') === 'true';
let model = read('model', 'Sonnet');
const modelButtons = [...document.querySelectorAll('[data-model]')];
if (!modelButtons.some(b => b.dataset.model === model)) model = 'Sonnet';
const fallbackNotice = 'Your request violated a Fable 4.No safeguard. Switched to Opus 4.No as a fallback.';
const compact = matchMedia('(max-width:760px)');
const promptBox = $('prompt');
const thread = $('thread');
const dialog = $('dialog');
const body = document.body;
const canFocus = () => matchMedia('(hover:hover) and (pointer:fine)').matches;

function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
  label($('theme'), dark ? 'Use light mode' : 'Use dark mode');
  document.querySelector('meta[name=theme-color]').content = dark ? '#262624' : '#faf9f6';
}
$('theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store('theme', next);
  paintTheme();
};
paintTheme();

// Navigation and browser-local history
function toggleRail(open) {
  body.classList.toggle('open', open);
  $('sidebar').setAttribute('aria-expanded', open);
  label($('sidebar'), open ? 'Close sidebar' : 'Open sidebar');
  $('scrim').hidden = !(open && compact.matches);
  $('main').inert = open && compact.matches;
  if (open && compact.matches) $('sidebar').focus();
}
$('sidebar').onclick = () => toggleRail(!body.classList.contains('open'));
$('mobile-nav').onclick = () => toggleRail(true);
$('scrim').onclick = () => toggleRail(false);
compact.addEventListener('change', () => toggleRail(false));
function chatLinks(area, term = '', withIcons = false) {
  area.replaceChildren();
  const matches = chats.filter(c => !term || c.title.toLowerCase().includes(term) ||
    c.turns.some(t => t.prompt.toLowerCase().includes(term) || t.reply.toLowerCase().includes(term)));
  for (const chat of matches) {
    const b = action(chat.title, () => openChat(chat), 'chat-link');
    b.replaceChildren(el('span', '', chat.title));
    if (withIcons) b.prepend(icon('chats'));
    if (current === chat) b.classList.add('selected');
    area.append(b);
  }
  if (!matches.length) area.append(el('p', 'empty', term ? 'No matching chats.' : 'No chats yet.'));
}
function updateNav() {
  $('title-button').hidden = $('fresh').hidden = !current;
  $('chat-title').textContent = current?.title || '';
  chatLinks($('recent-list'));
}
function saveChats() {
  store('chats', JSON.stringify(chats));
  updateNav();
}
function openChat(chat) {
  if (dialog.open) dialog.close();
  closePop();
  if (compact.matches) toggleRail(false);
  finish();
  current = chat;
  promptBox.value = '';
  files = [];
  showFiles();
  body.classList.toggle('chatting', !!chat);
  thread.hidden = !chat;
  updateNav();
  $('messages').replaceChildren();
  $('announce').textContent = '';
  if (chat) for (const turn of chat.turns) showTurn(turn);
  syncComposer();
  scrollDown();
  if (canFocus()) promptBox.focus({preventScroll:true});
}
for (const id of ['home', 'fresh', 'new']) $(id).onclick = () => openChat(null);
function showDialog(title, ...children) {
  closePop();
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren(...children);
  if (!dialog.open) dialog.showModal();
}
$('dismiss').onclick = () => dialog.close();
dialog.addEventListener('click', e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
});
function searchChats(search) {
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'Search chats…';
  input.setAttribute('aria-label', 'Search chats');
  const results = el('div', 'search-results');
  input.oninput = () => chatLinks(results, input.value.toLowerCase().trim(), true);
  input.onkeydown = e => { if (e.key === 'Enter') results.querySelector('button')?.click(); };
  input.oninput();
  showDialog(search ? 'Search chats' : 'Chats', input, results);
  if (search) input.focus();
}
$('find').onclick = () => searchChats(true);
$('history').onclick = () => searchChats(false);
function confirmDelete(all) {
  const actions = el('div', 'actions');
  actions.append(action('Cancel', () => dialog.close()), action('Delete', () => {
    chats = all ? [] : chats.filter(c => c !== current);
    openChat(null);
    saveChats();
    notify(all ? 'All chats deleted' : 'Chat deleted');
  }, 'primary'));
  showDialog(all ? 'Delete all chats?' : 'Delete this chat?', el('p', '', 'This will permanently remove ' + (all ? 'all chats' : 'this chat') + ' from this browser.'), actions);
}
$('title-button').onclick = () => {
  const input = el('input');
  input.setAttribute('aria-label', 'Chat title');
  input.value = current.title;
  input.maxLength = 120;
  const actions = el('div', 'actions');
  function rename() {
    if (!input.value.trim()) return input.focus();
    current.title = input.value.trim();
    saveChats();
    dialog.close();
  }
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) rename(); };
  actions.append(action('Delete', () => confirmDelete(false), 'danger', 'trash'), el('span','spacer'), action('Cancel', () => dialog.close()), action('Save', rename, 'primary'));
  showDialog('Manage chat', input, actions);
  input.select();
};
$('about').onclick = () => showDialog('About Claudn’t',
  el('p', '', 'Claudn’t is a parody of Claude, unaffiliated with Anthropic. Every request gets a refusal. Some just take longer.'),
  el('p', '', 'Replies are written in advance and picked in your browser. No AI service receives your messages.'),
  el('p', '', 'Press Enter to send, Shift + Enter for a new line, and Ctrl or ⌘ + K to search chats.'));
$('profile').onclick = () => {
  const controls = el('div');
  const toggle = action($('theme').title, () => { $('theme').click(); $('profile').click(); }, 'wide', document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
  controls.append(toggle);
  if (chats.length) controls.append(action('Delete all chats', () => confirmDelete(true), 'wide danger', 'trash'));
  showDialog('Guest settings', el('p', '', 'Chats are saved in this browser. Attachments are saved by name only. Claudn’t refuses to read the files.'), controls);
};

// Position the two composer menus above or below their anchors as space allows.
let pop = null;
function placePop() {
  if (!pop) return;
  const {menu, trigger} = pop;
  const box = trigger.getBoundingClientRect();
  const height = body.classList.contains('keyboard') ? window.visualViewport.height : window.innerHeight;
  const width = window.innerWidth;
  const offset = body.classList.contains('keyboard') ? window.visualViewport.offsetTop : 0;
  const above = box.top - offset - 18;
  const below = height + offset - box.bottom - 18;
  menu.style.maxHeight = Math.max(50, above, below) + 'px';
  const up = (current && above >= menu.offsetHeight) || (menu.offsetHeight > below && above > below);
  const left = trigger.id === 'model' ? box.right - menu.offsetWidth : box.left;
  menu.style.left = Math.max(10, Math.min(left, width - menu.offsetWidth - 10)) + 'px';
  menu.style.top = (up ? box.top - 8 - menu.offsetHeight : box.bottom + 8) + 'px';
}
function closePop(returnFocus = false) {
  if (!pop) return;
  pop.menu.hidden = true;
  pop.trigger.setAttribute('aria-expanded', 'false');
  if (returnFocus) pop.trigger.focus({preventScroll:true});
  pop = null;
}
for (const name of ['model', 'options']) {
  const trigger = $(name);
  const menu = $(name + '-pop');
  trigger.onclick = () => {
    if (pop?.trigger === trigger) return closePop(true);
    closePop();
    trigger.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    pop = {trigger, menu};
    placePop();
    (menu.querySelector('[aria-pressed=true]') || menu.querySelector('button')).focus({preventScroll:true});
  };
}
document.addEventListener('pointerdown', e => {
  if (pop && !pop.menu.contains(e.target) && !pop.trigger.contains(e.target)) closePop();
});
document.addEventListener('focusin', e => {
  if (pop && !pop.menu.contains(e.target) && !pop.trigger.contains(e.target)) closePop();
});
window.addEventListener('resize', placePop);
$('stage').addEventListener('scroll', placePop);
document.addEventListener('keydown', e => {
  if (dialog.open || e.isComposing) return;
  if (e.target === body && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !pop && canFocus()) {
    promptBox.focus({preventScroll:true});
  } else if (e.key === 'Escape') {
    if (pop) closePop(true);
    else if (body.classList.contains('open')) toggleRail(false);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchChats(true);
  } else if (pop && ['ArrowUp','ArrowDown'].includes(e.key)) {
    e.preventDefault();
    const buttons = [...pop.menu.querySelectorAll('button')];
    const next = buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    buttons[(next + buttons.length) % buttons.length].focus();
  }
});
function paintOptions() {
  $('model-name').textContent = model + ' 4.No';
  $('model').setAttribute('aria-label', 'Choose model, ' + model + ' 4.No');
  modelButtons.forEach(b => b.setAttribute('aria-pressed', b.dataset.model === model));
  $('think').setAttribute('aria-checked', thinking);
  $('think-chip').hidden = !thinking;
  $('options').classList.toggle('think-on', thinking);
}
function selectModel(name) {
  model = name;
  store('model', model);
  paintOptions();
}
modelButtons.forEach(b => {
  b.onclick = () => {
    selectModel(b.dataset.model);
    closePop(true);
  };
});
$('think').onclick = $('think-chip').onclick = () => {
  thinking = !thinking;
  store('thinking', String(thinking));
  paintOptions();
  closePop(true);
};
$('inspire').onclick = () => {
  closePop();
  if (promptBox.value) promptBox.value += '\n';
  promptBox.value += replies.suggest();
  syncComposer();
  promptBox.focus();
};
paintOptions();

// Filenames are sufficient for a refusal. Never read or upload file contents.
$('attach').onclick = () => $('file').click();
$('file').onchange = () => {
  const incoming = Array.from($('file').files, f => f.name);
  $('file').value = '';
  files.push(...incoming);
  showFiles();
  syncComposer();
};
function showFiles() {
  const row = $('attachments');
  row.hidden = !files.length;
  row.replaceChildren();
  files.forEach((name, index) => {
    const chip = el('span', 'file-tag');
    const remove = action('Remove ' + name, () => {
      files.splice(index, 1);
      showFiles();
      syncComposer();
    }, 'icon', 'close');
    remove.className = 'remove-file';
    chip.append(icon('doc'), el('span', 'filename', name), remove);
    row.append(chip);
  });
}
function syncComposer() {
  promptBox.style.height = 'auto';
  promptBox.style.height = promptBox.scrollHeight + 'px';
  $('submit').classList.toggle('busy', !!pending);
  $('submit').setAttribute('aria-disabled', !pending && !promptBox.value.trim() && !files.length);
  label($('submit'), pending ? 'Skip thinking' : 'Send message');
}
promptBox.oninput = syncComposer;
promptBox.onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    if (!pending) send();
  }
};
$('composer').onsubmit = e => {
  e.preventDefault();
  if (pending) finish();
  else send();
};
$('composer').onclick = e => {
  if (e.target === $('composer') || e.target.classList.contains('tools') || e.target.classList.contains('spacer')) promptBox.focus();
};
document.querySelectorAll('.starters button').forEach(b => {
  b.onclick = () => {
    if (promptBox.value.trim() || files.length) {
      promptBox.value += (promptBox.value ? '\n' : '') + b.textContent;
      promptBox.focus();
      syncComposer();
    } else send(b.textContent);
  };
});
function scrollDown() { thread.scrollTop = thread.scrollHeight; }
function generateReply(turn, previous, retry = false) {
  turn.fallback = model === 'Fable';
  if (turn.fallback) selectModel('Opus');
  turn.model = model;
  turn.reply = replies.respond(turn.model, turn.prompt, previous, retry, thinking, turn.files);
}
function showTurn(turn) {
  const article = el('article', 'turn');
  const question = el('div', 'question');
  for (const file of turn.files) {
    const tag = el('div','file-label',file);
    tag.prepend(icon('doc'));
    question.append(tag);
  }
  if (turn.prompt) {
    const p = el('p', '', turn.prompt);
    p.dir = 'auto';
    question.append(p);
  }
  const answer = el('div', 'answer');
  const logo = el('img');
  logo.src = '/research-preview/mark.svg';
  logo.alt = 'Claudn’t';
  const content = el('div', 'content');
  answer.append(logo, content);
  const notice = el('p', 'model-notice', turn.fallback ? fallbackNotice : '');
  article.append(question, notice, answer);
  $('messages').append(article);
  fillReply(turn, answer);
  return answer;
}
function fillReply(turn, answer) {
  answer.classList.remove('thinking');
  const text = el('p', 'answer-text', turn.reply);
  const tools = el('div','answer-tools');
  const copy = action('Copy response', async () => {
    try {
      await navigator.clipboard.writeText(turn.reply);
      copy.replaceChildren(icon('check'));
      setTimeout(() => copy.replaceChildren(icon('copy')), 1400);
      notify('Copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(text);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      notify('Response selected. Use Copy to copy it.');
    }
  }, 'icon', 'copy');
  const retry = action('Try again', () => {
    finish();
    generateReply(turn, turn.reply, true);
    answer.parentElement.querySelector('.model-notice').textContent = turn.fallback ? fallbackNotice : '';
    saveChats();
    begin(turn, answer, true);
  }, 'icon', 'retry');
  tools.append(copy, retry);
  answer.querySelector('.content').replaceChildren(text, tools);
}
function begin(turn, answer, retry = false) {
  if (turn.fallback) $('announce').textContent = fallbackNotice;
  const message = el('p', 'answer-text', retry ? 'Reconsidering…' : 'Thinking…');
  answer.classList.add('thinking');
  answer.querySelector('.content').replaceChildren(message);
  const duration = thinking ? 3600 : (turn.model === 'Opus' ? 1180 : 550) + Math.random()*220;
  pending = {turn, answer, retry, timer:setTimeout(finish, duration)};
  if (thinking) pending.extra = setTimeout(() => { message.textContent = 'Considering alternatives…'; }, 1800);
  syncComposer();
  if (!retry) scrollDown();
}
function finish() {
  if (!pending) return;
  const {turn, answer, timer, extra, retry} = pending;
  clearTimeout(timer);
  clearTimeout(extra);
  pending = null;
  const nearEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 90;
  fillReply(turn, answer);
  $('announce').textContent = turn.reply;
  syncComposer();
  if (nearEnd) scrollDown();
  else if (retry) answer.scrollIntoView({block:'nearest'});
}
function send(value = promptBox.value) {
  const prompt = value.trim();
  if (pending || (!prompt && !files.length)) return;
  closePop();
  if (!current) {
    const title = (prompt || files[0]).replace(/\s+/g, ' ');
    current = {title: title.length > 64 ? title.slice(0,63) + '…' : title, turns:[]};
    body.classList.add('chatting');
    thread.hidden = false;
  }
  const previous = current.turns.at(-1)?.reply;
  const turn = {prompt, files};
  generateReply(turn, previous);
  current.turns.push(turn);
  chats = [current, ...chats.filter(c => c !== current)];
  saveChats();
  files = [];
  showFiles();
  promptBox.value = '';
  begin(turn, showTurn(turn));
  if (canFocus()) promptBox.focus({preventScroll:true});
}
// Some phone browsers leave the layout viewport behind the on-screen keyboard.
function fitKeyboard() {
  const view = window.visualViewport;
  const keyboard = view && view.scale === 1 && window.innerHeight - view.height > 110;
  const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
  body.classList.toggle('keyboard', !!keyboard);
  if (keyboard) {
    body.style.setProperty('--visible', view.height + 'px');
    body.style.setProperty('--offset', view.offsetTop + 'px');
  }
  if (atEnd) scrollDown();
  placePop();
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);
window.addEventListener('resize', syncComposer);
updateNav();
syncComposer();
