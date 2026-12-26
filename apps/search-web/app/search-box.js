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
    <form className="search" action="/search" role="search" ref={box} onSubmit={() => remember(value.trim())}>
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
      <button>Search</button>
      {open && suggestions.length > 0 && (
        <div className="suggest" role="listbox">
          {suggestions.map(s => (
            <button type="button" key={s} role="option" onClick={() => choose(s)}>{s}</button>
          ))}
        </div>
      )}
    </form>
  );
}
