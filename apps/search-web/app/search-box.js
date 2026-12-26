'use client';

import { useEffect, useRef, useState } from 'react';

const RECENT_KEY = 'nexweb_recent';

export default function SearchBox({ q = '', compact = false }) {
  const [value, setValue] = useState(q);
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  const box = useRef(null);

  useEffect(() => {
    function onClick(e) {
      if (box.current && !box.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  function remember(term) {
    try {
      if (typeof window === 'undefined' || !term) return;
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter(t => t !== term);
      list.unshift(term);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
    } catch {}
  }

  function onChange(e) {
    const v = e.target.value;
    setValue(v);
    clearTimeout(timer.current);
    if (v.trim().length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/v1/suggest?q=' + encodeURIComponent(v.trim()));
        if (!res.ok) return;
        const data = await res.json();
        setSuggestions(data.suggestions || []);
        setOpen((data.suggestions || []).length > 0);
      } catch {}
    }, 150);
  }

  async function recentSuggestions() {
    if (value.trim().length < 2) return;
    try {
      const res = await fetch('/api/v1/suggest?q=' + encodeURIComponent(value.trim()));
      if (res.ok) {
        const data = await res.json();
        if (data.suggestions?.length) { setSuggestions(data.suggestions); setOpen(true); return; }
      }
    } catch {}
    try {
      const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      const filtered = recent.filter(t => t.toLowerCase().includes(value.trim().toLowerCase()));
      setSuggestions(filtered);
      setOpen(filtered.length > 0);
    } catch {}
  }

  function choose(s) {
    setValue(s);
    setOpen(false);
    remember(s);
    box.current?.requestSubmit?.();
  }

  return (
    <form className={`search${compact ? ' compact' : ''}`} action="/search" role="search" ref={box} onSubmit={() => remember(value.trim())}>
      <span className="search-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      </span>
      <input
        name="q"
        value={value}
        onChange={onChange}
        onFocus={recentSuggestions}
        placeholder="Search the web with NexWeb"
        aria-label="Search the web"
        maxLength={200}
        required
        autoComplete="off"
        autoFocus={!compact}
      />
      <button type="submit">Search</button>
      {open && suggestions.length > 0 && (
        <div className="suggest" role="listbox">
          {suggestions.map(s => (
            <button type="button" key={s} role="option" onClick={() => choose(s)}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              {s}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
