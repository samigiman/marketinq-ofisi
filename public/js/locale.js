export const officeLocale = () => document.documentElement.lang === 'en' ? 'en' : 'az';
export const officeText = (az, en) => officeLocale() === 'en' ? en : az;
