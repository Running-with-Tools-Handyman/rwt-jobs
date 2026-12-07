// Talk instead of typing: a textarea with a microphone button that turns speech into text.
// Uses the browser's built-in speech recognition (Chrome, Edge, Safari, Samsung Internet).
// Where the browser has none (Firefox), the button is hidden and phone users get a tip to use
// the mic on their keyboard instead. Spoken words are added after whatever is already typed.
import React, { useEffect, useRef, useState } from 'react';

const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
// Chrome on Android repeats words when it listens continuously, so there it listens for one go at a time.
const ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
const TOUCH = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

const ERRORS = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or just type.',
  'service-not-allowed': 'Voice typing is turned off in this browser. You can still type.',
  'audio-capture': "We couldn't find a microphone. You can still type.",
  'no-speech': "We didn't hear anything. Tap the mic and try again.",
  network: 'Voice typing needs an internet connection. You can still type.',
};

// Joins what was typed with what was said: one space between, and a capital letter to start a new sentence.
export function joinSpoken(typed, spoken) {
  const said = spoken.trim();
  if (!said) return typed;
  const before = typed.replace(/\s+$/, '');
  if (!before) return said.charAt(0).toUpperCase() + said.slice(1);
  const newSentence = /[.!?]$/.test(before);
  return before + ' ' + (newSentence ? said.charAt(0).toUpperCase() + said.slice(1) : said);
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SpeechTextarea({ value, onChange, lang = 'en-US', ...rest }) {
  const [listening, setListening] = useState(false);
  const [msg, setMsg] = useState('');
  const rec = useRef(null);
  const base = useRef('');
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => () => { if (rec.current) rec.current.abort(); }, []);

  const stop = () => { if (rec.current) rec.current.stop(); };

  const start = () => {
    setMsg('');
    const r = new Recognition();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = !ANDROID;
    base.current = latest.current || '';
    r.onresult = (e) => {
      let said = '';
      for (let i = 0; i < e.results.length; i += 1) said += e.results[i][0].transcript;
      onChange(joinSpoken(base.current, said));
    };
    r.onerror = (e) => { if (e.error !== 'aborted') setMsg(ERRORS[e.error] || "Voice typing stopped. Tap the mic to try again, or just type."); };
    r.onend = () => { setListening(false); rec.current = null; };
    rec.current = r;
    try { r.start(); setListening(true); } catch { rec.current = null; setMsg("Voice typing couldn't start. You can still type."); }
  };

  // Typing while the mic is on stops listening, so the two never fight over the text.
  const typed = (e) => { if (listening) { rec.current.abort(); } onChange(e.target.value); };

  return (
    <div className="speechbox">
      <textarea {...rest} value={value} onChange={typed} />
      {Recognition ? (
        <div className="speechrow">
          <button type="button" className={'micbtn' + (listening ? ' on' : '')} aria-pressed={listening}
            onClick={listening ? stop : start}>
            <MicIcon /><span>{listening ? 'Listening… tap to stop' : 'Talk instead of typing'}</span>
            {listening && <span className="micdot" aria-hidden="true" />}
          </button>
          <span className="small muted" role="status" aria-live="polite">{msg || (listening ? 'Go ahead and describe it. Your words show up above.' : '')}</span>
        </div>
      ) : TOUCH ? (
        <p className="small muted" style={{ margin: '6px 0 0' }}>Tip: tap the microphone on your keyboard to talk instead of typing.</p>
      ) : null}
    </div>
  );
}
