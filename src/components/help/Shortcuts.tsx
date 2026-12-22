import React, { useState } from 'react';
import { Search } from '../icons';
import { plural } from '../../utils/plural';
import { findShortcuts } from './shortcutList';

/** Every keyboard shortcut, searchable by what it does or by the key. */
export const Shortcuts: React.FC = () => {
  const [query, setQuery] = useState('');
  const groups = findShortcuts(query);
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  return (
    <section id="help-shortcuts" className="hc-keys" aria-labelledby="help-shortcuts-title">
      <h2 id="help-shortcuts-title" className="title-hand">
        Keyboard shortcuts
      </h2>
      <div className="hc-find">
        <label>
          <Search aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search shortcuts" placeholder="Search by action or key" autoComplete="off" spellCheck={false} />
        </label>
        <span role="status">{query.trim() ? plural(count, 'shortcut') : ''}</span>
      </div>
      <div className="hc-keylist">
        {groups.map((g) => (
          <React.Fragment key={g.title}>
            <h3>{g.title}</h3>
            <dl>
              {g.rows.map((r) => (
                <div key={r.keys.join()}>
                  <dt>{r.does}</dt>
                  <dd>{r.keys.map((k) => (k === 'to' || k === 'or' ? ` ${k} ` : <kbd key={k}>{k}</kbd>))}</dd>
                </div>
              ))}
            </dl>
          </React.Fragment>
        ))}
        {!count && <p>No shortcut matches “{query.trim()}”. Try what you want to do, such as “note”, or a key, such as “H”.</p>}
      </div>
    </section>
  );
};
