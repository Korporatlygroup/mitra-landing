import type { ReactNode } from 'react';

const IMAGE = /^\[image:(\d{1,2})\]$/;

/** Which pictures the text places itself; the others are shown after it. */
export function placedImages(text: string): Set<number> {
  return new Set(text.split(/\r?\n/).map((l) => IMAGE.exec(l.trim())?.[1]).filter(Boolean).map(Number));
}

/**
 * Plain text with just enough structure for readers: a blank line starts a new block, "## " makes a heading, lines starting
 * with "- " make a list and "[image:2]" on its own places the second picture. No HTML is ever interpreted.
 */
export default function ArticleBody({ text, image }: { text: string; image?: (n: number) => ReactNode }) {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}/).filter((b) => b.trim());
  return (
    <div className="ia-body" style={{ color: 'var(--text-2)' }}>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        const picture = IMAGE.exec(b.trim());
        if (picture) return <div key={i}>{image?.(Number(picture[1]))}</div>;
        if (b.startsWith('## ')) {
          return (
            <div key={i}>
              <h2 id={`s${i}`}>{lines[0]!.slice(3)}</h2>
              {lines.length > 1 ? (
                lines.slice(1).every((l) => l.startsWith('- ')) ? (
                  <ul>
                    {lines.slice(1).map((l, j) => (
                      <li key={j}>{l.slice(2)}</li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ whiteSpace: 'pre-line' }}>{lines.slice(1).join('\n')}</p>
                )
              ) : null}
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

/** The headings of the text, with the anchors ArticleBody gives them. */
export function headings(text: string): { id: string; title: string }[] {
  return text.replace(/\r/g, '').split(/\n{2,}/).filter((b) => b.trim()).flatMap((b, i) => (b.startsWith('## ') ? [{ id: `s${i}`, title: b.split('\n')[0]!.slice(3) }] : []));
}
