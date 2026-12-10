/** Words for condition fields and values. `t` is a translator for the "gov" namespace. */
import type { FieldKey } from './conditions';

type T = (key: string) => string;

export function optionLabel(t: T, locale: string, field: FieldKey, value: string): string {
  switch (field) {
    case 'country_of_incorporation':
    case 'target_market':
      return new Intl.DisplayNames([locale], { type: 'region' }).of(value) ?? value;
    case 'state':
    case 'state_of_incorporation':
      return value;
    case 'sector':
      return t(`biz.industry.${value}`);
    case 'halal':
      return t(`biz.halalStatus.${value}`);
    case 'interest':
      return t(`biz.interest.${value}`);
    case 'registration':
    case 'community':
    case 'citizenship':
      return t(value === 'licensed_or_registered' ? 'cond.opt.licensed_or_registered' : `f.${value}`);
    default:
      return t(`cond.opt.${field}.${value}`);
  }
}
