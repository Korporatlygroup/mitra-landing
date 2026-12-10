import Icon, { type IconName } from '@/components/ui/Icon';
import type { NewsCategory } from '@/server/services/news';

export const CAT_STYLE: Record<NewsCategory, { icon: IconName; tint: string; fg: string; label: string }> = {
  grants: { icon: 'money', tint: 'var(--tag-gold-bg)', fg: 'var(--tag-gold)', label: 'chipGrants' },
  financing: { icon: 'money', tint: 'var(--tag-gold-bg)', fg: 'var(--tag-gold)', label: 'chipFinancing' },
  equipment: { icon: 'money', tint: 'var(--tag-gold-bg)', fg: 'var(--tag-gold)', label: 'chipEquipment' },
  training: { icon: 'news', tint: 'var(--tag-blue-bg)', fg: 'var(--tag-blue)', label: 'chipTraining' },
  trade_fairs: { icon: 'calendar', tint: 'var(--tag-coral-bg)', fg: 'var(--tag-coral)', label: 'chipTradeFairs' },
  ai_digital: { icon: 'news', tint: 'var(--tag-blue-bg)', fg: 'var(--tag-blue)', label: 'chipAiDigital' },
  news: { icon: 'news', tint: 'var(--tag-violet-bg)', fg: 'var(--tag-violet)', label: 'chipNews' },
  policy: { icon: 'news', tint: 'var(--tag-violet-bg)', fg: 'var(--tag-violet)', label: 'chipPolicy' },
  export: { icon: 'money', tint: 'var(--tag-blue-bg)', fg: 'var(--tag-blue)', label: 'chipExport' },
  sourcing: { icon: 'users', tint: 'var(--tag-blue-bg)', fg: 'var(--tag-blue)', label: 'chipSourcing' },
  guides: { icon: 'news', tint: 'var(--tag-violet-bg)', fg: 'var(--tag-violet)', label: 'chipGuides' },
  stories: { icon: 'users', tint: 'var(--tag-coral-bg)', fg: 'var(--tag-coral)', label: 'chipStories' },
  deadlines: { icon: 'calendar', tint: 'var(--tag-coral-bg)', fg: 'var(--tag-coral)', label: 'chipDeadlines' },
  community: { icon: 'users', tint: 'var(--tag-violet-bg)', fg: 'var(--tag-violet)', label: 'chipCommunity' },
};

export function NewsCategoryTile({ category, size = 96 }: { category: NewsCategory; size?: number }) {
  const s = CAT_STYLE[category];
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: 18, background: s.tint, color: s.fg, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <Icon name={s.icon} size={Math.round(size / 2.8)} stroke={1.8} />
    </span>
  );
}

