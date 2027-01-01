import { useTheme } from '../../theme.jsx';
import { Icon } from './BrandMark.jsx';

export function ThemeToggle({ variant = 'sidebar' }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="w-9 h-9 rounded-control border border-light-border dark:border-dark-border flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated transition-colors cursor-pointer"
      >
        <Icon name={isDark ? 'light_mode' : 'dark_mode'} className="text-title-lg" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="flex items-center justify-between w-full px-md py-sm rounded-control text-light-text-secondary dark:text-dark-text-secondary hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated hover:text-light-on-surface dark:hover:text-white font-label text-label-md transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-md">
        <Icon name={isDark ? 'light_mode' : 'dark_mode'} className="text-title-lg" />
        <span>Appearance</span>
      </span>
      <span className="font-label text-label-sm px-sm py-0.5 rounded-full bg-light-surface-secondary dark:bg-dark-surface-elevated text-light-on-surface dark:text-dark-on-surface">
        {isDark ? 'Dark' : 'Light'}
      </span>
    </button>
  );
}
