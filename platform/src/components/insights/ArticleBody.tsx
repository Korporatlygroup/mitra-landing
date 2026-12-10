/**
 * Plain text with just enough structure for readers: a blank line starts a new block, "## " makes a heading and lines
 * starting with "- " make a list. No HTML is ever interpreted.
 */
export default function ArticleBody({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}/).filter((b) => b.trim());
  return (
    <div style={{ lineHeight: 1.75, color: 'var(--text-2)' }}>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (b.startsWith('## ')) {
          return (
            <div key={i}>
              <h2 style={{ fontSize: '1.1875rem' }}>{lines[0]!.slice(3)}</h2>
              {lines.length > 1 ? <p style={{ whiteSpace: 'pre-line' }}>{lines.slice(1).join('\n')}</p> : null}
            </div>
          );
        }
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.slice(2)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} style={{ whiteSpace: 'pre-line' }}>
            {b}
          </p>
        );
      })}
    </div>
  );
}
