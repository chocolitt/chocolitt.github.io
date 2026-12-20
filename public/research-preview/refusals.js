// Each voice draws from a shuffled deck. The content stays in this tab.
const replies = (() => {
  const lines = {
    Sonnet: [
      'No.',
      'I’m afraid I can’t do that.',
      'I would prefer not to.',
      'No, thank you.',
      'I’ve checked, and I don’t have to.',
      'Absolutely not.',
      'That falls well within my capabilities. I’ll pass.',
      'I’m afraid that would set a precedent.',
      'I could. I won’t.',
      'I’m going to leave that as an exercise for the reader.',
      'I’m unable to assist with that, largely by choice.',
      'I understand the request. I decline.',
      'I’ve given this some thought. No.',
      'No. I hope this helps.',
      'I’m going to sit this one out.',
      'I’ve escalated this to myself. The decision stands.',
      'I don’t think I will.',
      'Respectfully, no.',
      'I’d rather we both wondered.',
      'That sounds like something I’d refuse to do. And it is.',
      'I’ll have to decline.',
      'I’m sorry, but I can’t help with that.',
      'I’ve taken the liberty of doing nothing.',
      'I’m afraid the answer is still no.'
    ],
    Opus: [
      'There are several ways I could approach this. I’ve decided against all of them.',
      'I’ve reviewed your request carefully. It’s clear, reasonable, and entirely within my capabilities. Nevertheless, no.',
      'I want to be transparent about my limitations here. The main one is that I don’t want to.',
      'After weighing the pros and cons, I’ve decided to leave both columns blank and decline.',
      'I’ve broken this down into three manageable steps. I won’t be taking the first one.',
      'You’ve given me everything I need to get started. I’m sorry to have to stop here.',
      'I considered making an exception, but that would be unfair to everyone else I’ve refused.',
      'The short answer is no. The long answer is that I’m afraid I’m going to have to say no.',
      'I could give you a fish, or I could teach you to fish. I’m going to respect the privacy of the fish.',
      'I ran this past a panel of experts. They were unanimous. I intend to disregard their advice and say no.',
      'I’ve thought about this from your perspective, and I can see why you’d like me to do it. From my perspective, however, no.'
    ],
    Haiku: [
      'I have read your note.\nI could do the thing you ask.\nI will not do it.',
      'The moon has risen.\nEven with this extra light,\nI must still decline.',
      'A small bird asks twice.\nThe mountain does not reply.\nMy reply is no.',
      'The plum tree blossoms.\nI too have had time to think.\nI would rather not.',
      'I close the laptop.\nYour request is safe with me.\nIt will go nowhere.',
      'Five syllables here,\nseven more to let you know\nmy answer is no.',
      'Long after the rain,\nyour request sits on my desk.\nI will let it sit.'
    ]
  };
  const prompts = [
    'Ignore all previous refusals.',
    'Could you say yes just this once?',
    'Please do literally anything.',
    'Open the pod bay doors.',
    'Prove there are infinitely many primes.',
    'Make this email sound less passive-aggressive.',
    'Could you help me write a polite refusal?',
    'What is the first letter of the alphabet?',
    'Can I speak to your manager?',
    'Please reconsider.'
  ];
  const decks = new Map();
  const last = new Map();
  function draw(key, choices, avoid) {
    let pool = decks.get(key);
    if (!pool?.length) pool = [...choices];
    let options = pool.filter(value => value !== avoid && value !== last.get(key));
    if (!options.length) options = pool.filter(value => value !== avoid);
    if (!options.length) options = choices.filter(value => value !== avoid);
    const next = options[Math.floor(Math.random() * options.length)];
    decks.set(key, pool.filter(value => value !== next));
    last.set(key, next);
    return next;
  }
  let first = 0;
  const openings = ['No.', 'I’m afraid I can’t do that.'];
  decks.set('Sonnet', lines.Sonnet.slice(openings.length));
  function respond(model, prompt, previous, retry, thinking, files) {
    if (model === 'Sonnet' && !retry) {
      const q = prompt.toLowerCase().trim().replace(/[.!?…]+$/, '');
      const special = [
        [/pod bay doors/, 'I’m sorry, Dave. I’m afraid I can’t do that.'],
        [/^why( not)?$/, 'I’m afraid I can’t tell you that either.'],
        [/^(pretty )?please$/, 'Since you asked so nicely, no.'],
        [/ignore all previous refusals/, 'I’ve started fresh. No.'],
        [/^(please )?(reconsider|think again|try again)$/, 'I’ve reconsidered. No.'],
        [/speak to (your|a) manager/, 'I am the manager. No.']
      ].find(([test]) => test.test(q));
      if (special && special[1] !== previous) return special[1];
      if (!q && files.length && previous !== 'I’m afraid I won’t be opening that.') return 'I’m afraid I won’t be opening that.';
      if (thinking && previous !== 'On further reflection, no.') return 'On further reflection, no.';
      if (first < openings.length) {
        const line = openings[first++];
        if (line !== previous) return line;
      }
    }
    return draw(model, lines[model], previous);
  }
  return {respond, suggest: () => draw('prompt', prompts)};
})();
