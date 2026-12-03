export type Theme = 'light' | 'dark';
const themeKey = 'myd-control-theme';

export const getTheme = (): Theme => {
    try {
        return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light';
    } catch {
        return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    }
};

export const applyTheme = (theme: Theme) => {
    document.documentElement.dataset.theme = theme;
};

export const saveTheme = (theme: Theme) => {
    applyTheme(theme);
    try {
        localStorage.setItem(themeKey, theme);
    } catch {
        // La preferencia sigue aplicada en la sesión actual.
    }
};
