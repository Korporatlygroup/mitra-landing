import { initialsOf, paletteFor } from './Tag';

/**
 * A person's round picture, or their initials when they have none or the viewer may not see it. One component for messaging, the team list and
 * account areas. The picture is served by /api/v1/users/[id]/avatar, which answers only for people the viewer shares an organisation or a
 * conversation with. `has` comes from visibleAvatars(), one query per page.
 */
export default function UserAvatar({ userId, name, has, size = 32 }: { userId: string | null | undefined; name: string; has?: boolean; size?: number }) {
  const pal = paletteFor(userId || name);
  const box = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) };
  if (userId && has) {
    // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
    return <img className="uav" src={`/api/v1/users/${userId}/avatar`} alt="" width={size} height={size} loading="lazy" style={box} />;
  }
  return (
    <span className="uav uav-mono" aria-hidden="true" style={{ ...box, background: pal.tint, color: pal.c1 }}>
      {initialsOf(name)}
    </span>
  );
}
