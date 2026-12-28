/** The top bar while the scripts load. Keep it the same as the one in index.html, or the page moves. */
export function Shell() {
  return (
    <div className="app">
      <header className="topbar editor-bar">
        <h1>PinyinDocs</h1>
        <span className="save">Loading…</span>
      </header>
    </div>
  );
}
